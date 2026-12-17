/*
 * Arquivo: client.js
 * Descricao: cliente TCP (Node.js) da questao 2. Le os comandos do terminal
 *            (ADDFILE, DELETE, GETFILESLIST, GETFILE, EXIT), monta as requisicoes
 *            do protocolo binario, manda pro servidor byte a byte e mostra o
 *            resultado. Os downloads vao pra pasta "downloads".
 * Autor: Pedro Conrado
 * Data de criacao: 27/11/2026
 * Atualizacoes: 28/11/2026
 */

const net = require('node:net');
const fs = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline');

// Codigos dos comandos e dos status definidos no protocolo.
const ADD_FILE = 1, DELETE = 2, GET_FILES_LIST = 3, GET_FILE = 4;
const SUCCESS = 1, ERROR = 2;
const IO_BUFFER_SIZE = 64 * 1024;   // tamanho do bloco usado nos buffers de leitura/escrita

/**
 * Reader: junta os pedacos (chunks) que chegam do socket e entrega so quando ja
 * tem a quantidade de bytes pedida. Necessario porque o TCP e um fluxo de bytes
 * e nao respeita o limite das mensagens.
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
}

/**
 * Confere se um nome de arquivo e aceito pelo protocolo: de 1 a 255 bytes em
 * UTF-8, diferente de "." e "..", sem barras e sem caracteres de controle.
 *
 * @param {string} name nome do arquivo (so o nome, sem pasta)
 * @returns {boolean} true se o nome for valido; false caso contrario
 */
function validName(name) {
  const size = Buffer.byteLength(name, 'utf8');
  return size >= 1 && size <= 255 && name !== '.' && name !== '..'
    && !name.includes('/') && !name.includes('\\') && !/[\x00-\x1f]/.test(name);
}

/**
 * Manda o cabecalho de uma requisicao: 1 byte de tipo (1 = requisicao), 1 byte
 * de comando, 1 byte com o tamanho do nome e o nome em UTF-8.
 *
 * @param {net.Socket} socket socket TCP conectado
 * @param {number} command codigo do comando (ADD_FILE, DELETE, GET_FILES_LIST ou GET_FILE)
 * @param {string} [name=''] nome do arquivo; vazio no GETFILESLIST
 * @returns {void}
 */
function sendRequest(socket, command, name = '') {
  const filename = Buffer.from(name, 'utf8');
  socket.write(Buffer.concat([Buffer.from([1, command, filename.length]), filename]));
}

/**
 * Le o cabecalho de resposta de 3 bytes (tipo, comando, status) e confere se
 * esta certo pro comando que vc enviou.
 *
 * @param {Reader} reader leitor do socket
 * @param {number} command codigo do comando que se espera na resposta
 * @returns {Promise<number>} SUCCESS (1) ou ERROR (2); rejeita com Error se a
 *          resposta vier fora do protocolo
 */
async function readStatus(reader, command) {
  const header = await reader.read(3);
  if (header[0] !== 2 || header[1] !== command || ![SUCCESS, ERROR].includes(header[2])) {
    throw new Error('Resposta inválida do servidor');
  }
  return header[2];
}

/**
 * BufferedFileReader: le um arquivo em blocos de 64 KB e entrega um byte por
 * vez (igual ao BufferedInputStream do Java). Assim o envio continua byte a
 * byte sem fazer uma leitura de disco por byte.
 */
class BufferedFileReader {
  /**
   * @param {import('node:fs/promises').FileHandle} fileHandle arquivo aberto pra leitura
   */
  constructor(fileHandle) {
    this.fileHandle = fileHandle;
    this.block = Buffer.alloc(IO_BUFFER_SIZE);
    this.blockLength = 0;
    this.blockPosition = 0;
    this.filePosition = 0;
  }

  /**
   * Devolve o proximo byte do arquivo, lendo um bloco novo do disco quando o
   * atual acaba.
   *
   * @returns {Promise<number>} valor do byte (0 a 255), ou -1 se o arquivo acabou
   */
  async readByte() {
    if (this.blockPosition === this.blockLength) {
      const { bytesRead } = await this.fileHandle.read(this.block, 0, IO_BUFFER_SIZE, this.filePosition);
      if (bytesRead === 0) return -1;
      this.blockLength = bytesRead;
      this.blockPosition = 0;
      this.filePosition += bytesRead;
    }
    return this.block[this.blockPosition++];
  }
}

/**
 * BufferedByteWriter: recebe um byte por vez e so grava quando junta 64 KB (ou
 * no flush), igual ao BufferedOutputStream do Java. Serve tanto pro socket
 * quanto pro arquivo baixado.
 */
class BufferedByteWriter {
  /**
   * @param {function(Buffer): Promise<void>} writeBlock funcao que grava um bloco
   *        de bytes no destino (socket ou arquivo)
   */
  constructor(writeBlock) {
    this.writeBlock = writeBlock;
    this.block = Buffer.alloc(IO_BUFFER_SIZE);
    this.usedBytes = 0;
  }

  /**
   * Guarda um byte; se o bloco encher, grava no destino.
   *
   * @param {number} byteValue valor do byte (0 a 255)
   * @returns {Promise<void>}
   */
  async writeByte(byteValue) {
    this.block[this.usedBytes++] = byteValue;
    if (this.usedBytes === IO_BUFFER_SIZE) await this.flush();
  }

  /**
   * Grava no destino os bytes que ainda estao guardados.
   *
   * @returns {Promise<void>}
   */
  async flush() {
    if (this.usedBytes === 0) return;
    const pendingBytes = Buffer.from(this.block.subarray(0, this.usedBytes));
    this.usedBytes = 0;
    await this.writeBlock(pendingBytes);
  }
}

/**
 * Escreve um bloco no socket, esperando o evento 'drain' se o buffer interno do
 * socket estiver cheio (assim nao estoura a memoria).
 *
 * @param {net.Socket} socket socket TCP conectado
 * @param {Buffer} bytes bloco a enviar
 * @returns {Promise<void>} resolve quando o bloco ja pode ser considerado enviado
 */
async function writeToSocket(socket, bytes) {
  if (!socket.write(bytes)) {
    await new Promise(resolve => socket.once('drain', resolve));
  }
}

/**
 * Comando ADDFILE: envia um arquivo local pro servidor. Manda o cabecalho, os 4
 * bytes de tamanho (big endian) e o conteudo byte a byte, depois mostra SUCCESS
 * ou ERROR. Nao envia se o nome for invalido ou o arquivo estiver vazio ou
 * passar de 4 GB.
 *
 * @param {net.Socket} socket socket TCP conectado
 * @param {Reader} reader leitor do socket
 * @param {string} filename caminho do arquivo local que vai ser enviado
 * @returns {Promise<void>} resolve depois de mostrar o resultado na tela
 */
async function addFile(socket, reader, filename) {
  let file;
  try {
    file = await fs.open(filename, 'r');
    const size = (await file.stat()).size;
    const name = path.basename(filename);
    if (!validName(name) || size < 1 || size > 0xffffffff) {
      console.log('Nome ou tamanho fora do limite do protocolo');
      return;
    }
    sendRequest(socket, ADD_FILE, name);
    //reserva os 4 bytes na memoria 
    const sizeBytes = Buffer.alloc(4);
    //escreve um inteiro sem sinal de 32 bits em big enndian 
    sizeBytes.writeUInt32BE(size);
    socket.write(sizeBytes);
    const fileReader = new BufferedFileReader(file);
    const socketWriter = new BufferedByteWriter(bytes => writeToSocket(socket, bytes));
    for (let byteIndex = 0; byteIndex < size; byteIndex++) {
      const byteValue = await fileReader.readByte();
      if (byteValue === -1) {
        throw new Error('Arquivo alterado durante o envio');
      }
      await socketWriter.writeByte(byteValue);
    }
    await socketWriter.flush();
    const status = await readStatus(reader, ADD_FILE);
    console.log(status === SUCCESS ? 'SUCCESS' : 'ERROR');
  } catch (error) {
    if (error.code === 'ENOENT') {
      console.log('Arquivo local não encontrado');
    } else {
      throw error;
    }
  } finally {
    if (file) {
      await file.close();
    }
  }
}

/**
 * Comando DELETE: pede pro servidor apagar um arquivo e mostra SUCCESS ou ERROR.
 *
 * @param {net.Socket} socket socket TCP conectado
 * @param {Reader} reader leitor do socket
 * @param {string} name nome do arquivo no servidor
 * @returns {Promise<void>} resolve depois de mostrar o resultado na tela
 */
async function deleteFile(socket, reader, name) {
  if (!validName(name)) {
    console.log('Nome de arquivo inválido');
    return;
  }
  sendRequest(socket, DELETE, name);
  const status = await readStatus(reader, DELETE);
  console.log(status === SUCCESS ? 'SUCCESS' : 'ERROR');
}

/**
 * Comando GETFILESLIST: pede a lista de arquivos do servidor. Le a quantidade
 * (2 bytes big endian) e depois, pra cada arquivo, 1 byte de tamanho e o nome.
 *
 * @param {net.Socket} socket socket TCP conectado
 * @param {Reader} reader leitor do socket
 * @returns {Promise<void>} resolve depois de listar os nomes na tela
 */
async function listFiles(socket, reader) {
  sendRequest(socket, GET_FILES_LIST);
  if ((await readStatus(reader, GET_FILES_LIST)) === ERROR) {
    console.log('ERROR');
    return;
  }
  const count = (await reader.read(2)).readUInt16BE();
  console.log(`${count} arquivo(s):`);
  for (let i = 0; i < count; i++) {
    const size = (await reader.read(1))[0];
    console.log('- ' + (await reader.read(size)).toString('utf8'));
  }
}

/**
 * Comando GETFILE: baixa um arquivo do servidor. Le o tamanho (4 bytes big
 * endian) e o conteudo byte a byte num arquivo temporario; no fim copia pra
 * pasta "downloads" com o nome original.
 *
 * @param {net.Socket} socket socket TCP conectado
 * @param {Reader} reader leitor do socket
 * @param {string} name nome do arquivo no servidor
 * @returns {Promise<void>} resolve depois de salvar o arquivo (ou mostrar ERROR)
 */
async function getFile(socket, reader, name) {
  if (!validName(name)) {
    console.log('Nome de arquivo inválido');
    return;
  }
  sendRequest(socket, GET_FILE, name);
  if ((await readStatus(reader, GET_FILE)) === ERROR) {
    console.log('ERROR');
    return;
  }
  const size = (await reader.read(4)).readUInt32BE();
  const downloads = path.resolve('downloads');
  await fs.mkdir(downloads, { recursive: true });
  const temporary = path.join(downloads, `.download-${process.pid}.tmp`);
  try {
    const file = await fs.open(temporary, 'w');
    try {
      const fileWriter = new BufferedByteWriter(async bytes => { await file.write(bytes); });
      for (let byteIndex = 0; byteIndex < size; byteIndex++) {
        await fileWriter.writeByte((await reader.read(1))[0]);
      }
      await fileWriter.flush();
    } finally {
      await file.close();
    }
    const target = path.join(downloads, name);
    await fs.copyFile(temporary, target);
    console.log('Salvo em ' + target);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

/**
 * Funcao principal: conecta no servidor, le os comandos do teclado (em
 * maiusculas ou minusculas) e chama a funcao de cada um (addFile, deleteFile,
 * listFiles, getFile).
 *
 * Parametros de linha de comando: argv[2] = host (padrao "localhost") e
 * argv[3] = porta (padrao 9001).
 *
 * @returns {Promise<void>} termina quando o usuario digita EXIT; rejeita se nao
 *          conseguir conectar
 */
async function main() {
  const host = process.argv[2] || 'localhost';
  const port = Number(process.argv[3] || 9001);
  const socket = net.createConnection({ host, port });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('error', reject);
  }).catch(() => {
    throw new Error(`Não foi possível conectar a ${host}:${port}. Inicie o servidor Java primeiro.`);
  });
  const reader = new Reader(socket);
  const keyboard = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
  console.log('ADDFILE caminho | DELETE nome | GETFILESLIST | GETFILE nome | EXIT');
  keyboard.prompt();
  try {
    for await (const typedLine of keyboard) {
      // o nome do comando pode vir em maiusculas ou minusculas; o nome do arquivo nao muda
      const [typedCommand = '', ...argumentWords] = typedLine.trim().split(' ');
      const commandName = typedCommand.toUpperCase();
      const argument = argumentWords.join(' ').trim();
      if (commandName === 'EXIT') {
        break;
      }

      if (commandName === 'ADDFILE' && argument) {
        await addFile(socket, reader, argument);
      } else if (commandName === 'DELETE' && argument) {
        await deleteFile(socket, reader, argument);
      } else if (commandName === 'GETFILESLIST' && !argument) {
        await listFiles(socket, reader);
      } else if (commandName === 'GETFILE' && argument) {
        await getFile(socket, reader, argument);
      } else if (typedLine.trim()) {
        console.log('Comando desconhecido ou sem o nome do arquivo');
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
