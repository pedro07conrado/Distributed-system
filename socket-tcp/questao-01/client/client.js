/*
 * Arquivo: client.js
 * Descricao: cliente TCP (Node.js) da questao 1. Le os comandos digitados no
 *            terminal (CONNECT, PWD, CHDIR, GETFILES, GETDIRS, EXIT), calcula o
 *            SHA-512 da senha no CONNECT, manda tudo pro servidor como String UTF
 *            e mostra as respostas na tela.
 * Autor: Pedro Conrado
 * Data de criacao: 25/11/2026
 * Atualizacoes: 27/11/2026, 28/11/2026
 */

const net = require('node:net');
const crypto = require('node:crypto');
const readline = require('node:readline');

/**
 * Envia uma String no formato "modified UTF-8" do Java (writeUTF): 2 bytes com o
 * tamanho em big endian e depois os bytes do texto. Faz a conversao na mao pra
 * ficar igual ao que o readUTF do servidor espera.
 *
 * @param {net.Socket} socket socket TCP ja conectado
 * @param {string} text texto que vai ser enviado
 * @returns {void} nao retorna nada; lanca Error se o texto passar de 65535 bytes
 */
function writeUTF(socket, text) {
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 1 && code <= 0x7f) {
      bytes.push(code);
    } else if (code <= 0x7ff) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  if (bytes.length > 65535) {
    throw new Error('Mensagem grande demais');
  }
  const header = Buffer.alloc(2);
  header.writeUInt16BE(bytes.length);
  socket.write(Buffer.concat([header, Buffer.from(bytes)]));
}

/**
 * Reader: junta os pedacos (chunks) que chegam do socket e entrega so quando ja
 * tem a quantidade de bytes pedida. Precisa disso porque o TCP e um fluxo de
 * bytes e nao respeita o limite das mensagens.
 */
class Reader {
  /**
   * @param {net.Socket} socket socket TCP de onde vao vir os dados
   */
  constructor(socket) {
    this.buffer = Buffer.alloc(0);
    this.waiting = null;
    this.error = null;
    socket.on('data', chunk => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.finish();
    });
    socket.on('end', () => this.fail(new Error('Servidor desconectou')));
    socket.on('error', error => this.fail(error));
  }

  /**
   * Se tem alguem esperando bytes e o buffer ja tem o suficiente, entrega e
   * limpa a espera.
   *
   * @returns {void}
   */
  finish() {
    if (this.waiting && this.buffer.length >= this.waiting.size) {
      const { size, resolve } = this.waiting;
      this.waiting = null;
      const result = this.buffer.subarray(0, size);
      this.buffer = this.buffer.subarray(size);
      resolve(result);
    }
  }

  /**
   * Guarda o erro e rejeita a leitura que estava pendente (se houver).
   *
   * @param {Error} error erro ocorrido no socket
   * @returns {void}
   */
  fail(error) {
    this.error = error;
    if (this.waiting) {
      this.waiting.reject(error);
      this.waiting = null;
    }
  }

  /**
   * Le exatamente "size" bytes, esperando chegar se ainda nao tiver tudo.
   *
   * @param {number} size quantidade de bytes que vc quer ler
   * @returns {Promise<Buffer>} promessa com os bytes lidos; rejeita se a conexao cair
   */
  read(size) {
    if (this.error) return Promise.reject(this.error);
    if (this.buffer.length >= size) {
      const result = this.buffer.subarray(0, size);
      this.buffer = this.buffer.subarray(size);
      return Promise.resolve(result);
    }
    return new Promise((resolve, reject) => { this.waiting = { size, resolve, reject }; });
  }

  /**
   * Le uma String no formato writeUTF do Java (2 bytes de tamanho + bytes do
   * texto em "modified UTF-8") e decodifica.
   *
   * @returns {Promise<string>} promessa com o texto recebido; rejeita se o
   *          servidor mandar uma sequencia UTF invalida
   */
  async readUTF() {
    const length = (await this.read(2)).readUInt16BE();
    const bytes = await this.read(length);
    const codes = [];
    for (let i = 0; i < bytes.length;) {
      const first = bytes[i++];
      if (first <= 0x7f) {
        codes.push(first);
      } else if ((first & 0xe0) === 0xc0) {
        codes.push(((first & 0x1f) << 6) | (bytes[i++] & 0x3f));
      } else if ((first & 0xf0) === 0xe0) {
        codes.push(((first & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
      } else {
        throw new Error('Resposta UTF inválida');
      }
    }
    return String.fromCharCode(...codes);
  }
}

/**
 * Funcao principal: conecta no servidor, fica lendo comandos do teclado e
 * mostra as respostas. Os comandos podem ser digitados em maiusculas ou
 * minusculas. No CONNECT troca a senha pelo hash SHA-512 antes de enviar. Em
 * GETFILES/GETDIRS le a quantidade e depois cada nome.
 *
 * Parametros de linha de comando: argv[2] = host (padrao "localhost") e
 * argv[3] = porta (padrao 9000).
 *
 * @returns {Promise<void>} termina quando o usuario digita EXIT ou a conexao cai;
 *          rejeita se nao conseguir conectar
 */
async function main() {
  const host = process.argv[2] || 'localhost';
  const port = Number(process.argv[3] || 9000);
  const socket = net.createConnection({ host, port });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('error', reject);
  }).catch(() => {
    throw new Error(`Não foi possível conectar a ${host}:${port}. Inicie o servidor Java primeiro.`);
  });
  const reader = new Reader(socket);
  const keyboard = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
  console.log('CONNECT usuario, senha | PWD | CHDIR caminho | GETFILES | GETDIRS | EXIT');
  keyboard.prompt();
  try {
    for await (const typedLine of keyboard) {
      let command = typedLine.trim();
      if (!command) {
        keyboard.prompt();
        continue;
      }
      // so o nome do comando e comparado sem diferenciar maiusculas/minusculas
      const commandName = command.split(' ')[0].toUpperCase();
      if (commandName === 'CONNECT') {
        const userAndPassword = command.slice('CONNECT'.length).split(',');
        if (userAndPassword.length !== 2 || !userAndPassword[0].trim() || !userAndPassword[1].trim()) {
          console.log('Use CONNECT usuario, senha');
          keyboard.prompt();
          continue;
        }
        const passwordHash = crypto.createHash('sha512').update(userAndPassword[1].trim(), 'utf8').digest('hex');
        command = `CONNECT ${userAndPassword[0].trim()}, ${passwordHash}`;
      }
      writeUTF(socket, command);
      if (commandName === 'EXIT') {
        break;
      }
      const answer = await reader.readUTF();
      if ((commandName === 'GETFILES' || commandName === 'GETDIRS') && answer !== 'ERROR') {
        console.log(`${answer} item(ns):`);
        for (let itemIndex = 0; itemIndex < Number(answer); itemIndex++) {
          console.log('- ' + await reader.readUTF());
        }
      } else {
        console.log(answer);
      }
      keyboard.prompt();
    }
  } finally {
    keyboard.close();
    socket.end();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
