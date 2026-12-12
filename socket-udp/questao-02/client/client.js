/*
 * Arquivo: client.js
 * Descricao: cliente UDP de upload de arquivo (questao 2). Segue o protocolo da
 *            atividade em modo "pare e espere": manda Request, Header, varios Data
 *            de ate 1024 bytes e o Checksum (SHA-1), esperando a confirmacao de
 *            cada um (ACK ou Response) antes de mandar o proximo. Se a confirmacao
 *            nao chega em 200 ms, reenvia; depois de mais de 5 reenvios desiste.
 * Autor: Pedro Conrado
 * Data de criacao: 07/10/2026
 * Atualizacoes: 12/10/2026
 */

const dgram = require('node:dgram');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const [filename, host = '127.0.0.1', portText = '9003'] = process.argv.slice(2);
const port = Number(portText);
if (!filename || !Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Uso: node client/client.js caminhoArquivo [host porta]');
  process.exit(1);
}

// Tipos de mensagem, comando e status definidos no protocolo.
const TYPE_REQUEST = 0x01, TYPE_RESPONSE = 0x02, TYPE_HEADER = 0x03;
const TYPE_DATA = 0x04, TYPE_CHECKSUM = 0x05, TYPE_ACK = 0x06;
const COMMAND_ADD_FILE = 0x01;
const STATUS_SUCCESS = 0x01;
const MAX_PAYLOAD_SIZE = 1024;
const RETRANSMISSION_TIMEOUT_MS = 200;
const MAX_RETRANSMISSIONS = 5;

const udpSocket = dgram.createSocket('udp4');
let pendingWait;   // envio que esta esperando confirmacao do servidor

/**
 * Trata os datagramas que chegam do servidor. Entrega pro envio que esta
 * esperando so se o datagrama for a confirmacao esperada; o resto (ACKs
 * atrasados de reenvios antigos, por exemplo) e ignorado.
 *
 * @param {Buffer} bytes datagrama recebido do servidor
 */
udpSocket.on('message', bytes => {
  if (!pendingWait) return;
  const isAck = bytes.length === 5 && bytes[0] === TYPE_ACK;
  const isResponse = bytes.length === 2 && bytes[0] === TYPE_RESPONSE;
  if (isAck && !pendingWait.expectsResponse && bytes.readUInt32BE(1) === pendingWait.expectedSequence) {
    pendingWait.finish({ status: STATUS_SUCCESS });
  } else if (isResponse) {
    pendingWait.finish({ status: bytes[1] });
  }
});

/**
 * Envia um pacote e espera a confirmacao dele. Se nao vier em 200 ms, reenvia,
 * ate 5 reenvios; depois disso desiste com erro.
 *
 * @param {Buffer} packetBytes pacote pronto pra enviar
 * @param {number} expectedSequence sequencia que o ACK deve trazer (0 pra Request/Header)
 * @param {boolean} expectsResponse true quando a confirmacao esperada e uma
 *        Response (caso do Checksum); false quando e um ACK
 * @returns {Promise<{status: number}>} status da confirmacao (1 = sucesso, 2 =
 *          erro; um ACK conta como sucesso); rejeita se nao houver confirmacao
 *          ou se o envio falhar
 */
function sendAndWaitConfirmation(packetBytes, expectedSequence, expectsResponse = false) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const transmit = () => {
      if (attempts > MAX_RETRANSMISSIONS) {
        pendingWait = null;
        reject(new Error('Sem resposta do servidor (muitos reenvios)'));
        return;
      }
      attempts++;
      udpSocket.send(packetBytes, port, host, error => {
        if (error) { clearTimeout(pendingWait?.timer); pendingWait = null; reject(error); }
      });
      pendingWait.timer = setTimeout(transmit, RETRANSMISSION_TIMEOUT_MS);
    };
    pendingWait = {
      expectedSequence,
      expectsResponse,
      timer: null,
      finish: result => {
        clearTimeout(pendingWait.timer);
        pendingWait = null;
        resolve(result);
      },
    };
    transmit();
  });
}

/**
 * Funcao principal: le o arquivo e faz o upload. Passos: Request (espera
 * ACK 0), Header com nome e tamanho (espera ACK 0), Data com sequencia 1, 2,
 * 3... mostrando o progresso (espera ACK de cada) e Checksum com o SHA-1
 * (espera Response).
 *
 * @returns {Promise<void>} resolve quando o servidor confirmar o arquivo; rejeita
 *          se o servidor recusar, o arquivo for invalido ou faltar resposta
 */
async function main() {
  const fileStats = await fsp.stat(filename);
  if (!fileStats.isFile() || !Number.isSafeInteger(fileStats.size)) throw new Error('Arquivo inválido ou grande demais');
  const nameBytes = Buffer.from(path.basename(filename), 'utf8');
  if (nameBytes.length < 1 || nameBytes.length > 255) throw new Error('Nome excede 255 bytes UTF-8');

  const requestPacket = Buffer.from([TYPE_REQUEST, COMMAND_ADD_FILE]);
  if ((await sendAndWaitConfirmation(requestPacket, 0)).status !== STATUS_SUCCESS) throw new Error('Servidor recusou a requisição');

  const headerPacket = Buffer.alloc(10 + nameBytes.length);
  headerPacket[0] = TYPE_HEADER;
  headerPacket[1] = nameBytes.length;
  headerPacket.writeBigUInt64BE(BigInt(fileStats.size), 2);
  nameBytes.copy(headerPacket, 10);
  if ((await sendAndWaitConfirmation(headerPacket, 0)).status !== STATUS_SUCCESS) throw new Error('Servidor recusou o nome ou o tamanho do arquivo');

  const fileHandle = await fsp.open(filename, 'r');
  const sha1Hash = crypto.createHash('sha1');
  let bytesSent = 0, sequenceNumber = 1, lastPercentShown = -1;
  try {
    const chunkBuffer = Buffer.alloc(MAX_PAYLOAD_SIZE);
    while (bytesSent < fileStats.size) {
      const chunkLength = Math.min(MAX_PAYLOAD_SIZE, fileStats.size - bytesSent);
      const { bytesRead } = await fileHandle.read(chunkBuffer, 0, chunkLength, bytesSent);
      if (bytesRead !== chunkLength) throw new Error('Arquivo alterado durante envio');
      const dataPacket = Buffer.alloc(7 + chunkLength);
      dataPacket[0] = TYPE_DATA;
      dataPacket.writeUInt32BE(sequenceNumber, 1);
      dataPacket.writeUInt16BE(chunkLength, 5);
      chunkBuffer.copy(dataPacket, 7, 0, chunkLength);
      if ((await sendAndWaitConfirmation(dataPacket, sequenceNumber)).status !== STATUS_SUCCESS) throw new Error(`Servidor rejeitou o bloco ${sequenceNumber}`);
      sha1Hash.update(chunkBuffer.subarray(0, chunkLength));
      bytesSent += chunkLength;
      sequenceNumber++;
      const percent = Math.floor(bytesSent * 100 / fileStats.size);
      if (percent >= lastPercentShown + 10 || percent === 100) {
        process.stdout.write(`\rEnviado: ${percent}% (${bytesSent}/${fileStats.size} bytes)`);
        lastPercentShown = percent;
      }
    }
  } finally { await fileHandle.close(); }

  const checksumPacket = Buffer.alloc(21);
  checksumPacket[0] = TYPE_CHECKSUM;
  sha1Hash.digest().copy(checksumPacket, 1);
  if ((await sendAndWaitConfirmation(checksumPacket, 0, true)).status !== STATUS_SUCCESS) throw new Error('SHA-1 não confere ou falha ao salvar');
  console.log(`\nConcluído: ${nameBytes.toString('utf8')}`);
}

main().catch(error => { console.error(`\n${error.message}`); process.exitCode = 1; })
  .finally(() => udpSocket.close());
