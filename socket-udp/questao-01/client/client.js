/*
 * Arquivo: client.js
 * Descricao: cliente do chat P2P por UDP (questao 1). Abre um socket UDP pra
 *            receber/enviar mensagens direto pros outros peers, e (opcional) uma
 *            conexao TCP com o PeerRegistry pra descobrir quem esta online.
 *            Suporta mensagem normal, emoji, URL (validada antes de enviar) e
 *            ECHO (teste de "esta vivo?", com espera de 10 s).
 *            Formato do datagrama: tipo(1) | tam. apelido(1) | apelido | tam. msg(1) | msg
 * Autor: Pedro Conrado
 * Data de criacao: 05/10/2026
 * Atualizacoes: 07/10/2026, 12/10/2026
 */

const dgram = require('node:dgram');
const net = require('node:net');
const readline = require('node:readline');
const crypto = require('node:crypto');

const [nickname, portText, registryHost, registryPortText] = process.argv.slice(2);
const localPort = Number(portText);
const nicknameBytes = Buffer.from(nickname || '', 'utf8');
if (nicknameBytes.length < 1 || nicknameBytes.length > 64 || !Number.isInteger(localPort) || localPort < 1 || localPort > 65535) {
  console.error('Uso: node client/client.js apelido portaUDP [hostRegistro portaTCP]');
  process.exit(1);
}

// Tipos de mensagem do protocolo.
const TYPE_NORMAL = 1, TYPE_EMOJI = 2, TYPE_URL = 3, TYPE_ECHO = 4;
const TYPE_NAMES = ['', 'mensagem', 'emoji', 'URL'];
const MAX_MESSAGE_BYTES = 255;
const ECHO_WAIT_TIME_MS = 10000;    // tempo maximo esperando a volta de um ECHO

const udpSocket = dgram.createSocket('udp4');
const knownPeers = new Map();       // apelido -> { host, port } dos peers conhecidos
const awaitingEcho = new Map();     // texto do ECHO enviado -> timer de "usuario inativo"
let registryConnection;             // conexao TCP com o PeerRegistry
let peerLinesRemaining = 0;         // quantas linhas PEER ainda faltam chegar
let incomingPeerList = new Map();   // lista nova sendo montada enquanto chega

/**
 * Confere se o texto e uma URL valida (http, https ou ftp), pra nao enviar
 * link quebrado no tipo 3.
 *
 * @param {string} text texto digitado
 * @returns {boolean} true se for uma URL valida; false caso contrario
 */
function isValidUrl(text) {
  try {
    const url = new URL(text);
    return ['http:', 'https:', 'ftp:'].includes(url.protocol) && url.hostname !== '';
  } catch {
    return false;
  }
}

/**
 * Para de esperar um ECHO (porque voltou ou porque deu erro no envio) e cancela
 * o timer de "usuario inativo".
 *
 * @param {string} echoText texto aleatorio que identifica o ECHO
 * @returns {boolean} true se esse ECHO estava sendo esperado; false caso contrario
 */
function stopWaitingEcho(echoText) {
  const timer = awaitingEcho.get(echoText);
  if (timer === undefined) return false;
  clearTimeout(timer);
  awaitingEcho.delete(echoText);
  return true;
}

/**
 * Monta o datagrama do chat: tipo, tamanho do apelido, apelido, tamanho da
 * mensagem e a mensagem (tudo em UTF-8).
 *
 * @param {number} type tipo da mensagem: 1 = mensagem, 2 = emoji, 3 = URL, 4 = ECHO
 * @param {string} text conteudo da mensagem
 * @returns {Buffer} bytes prontos pra enviar; lanca Error se a mensagem passar de 255 bytes
 */
function buildPacket(type, text) {
  const messageBytes = Buffer.from(text, 'utf8');
  if (messageBytes.length > MAX_MESSAGE_BYTES) throw new Error('Mensagem excede 255 bytes UTF-8');
  return Buffer.concat([Buffer.from([type, nicknameBytes.length]), nicknameBytes, Buffer.from([messageBytes.length]), messageBytes]);
}

/**
 * Envia uma mensagem UDP pra um peer e mostra na tela o resultado do envio. Se
 * for ECHO, liga um timer de 10 s: se a resposta nao voltar nesse tempo, avisa
 * que o usuario esta inativo.
 *
 * @param {{host: string, port: number}} peer endereco UDP de destino
 * @param {number} type tipo da mensagem (1 a 4)
 * @param {string} text conteudo da mensagem
 * @param {string} recipient apelido do destinatario (so pra mostrar na tela)
 * @returns {void}
 */
function sendMessage(peer, type, text, recipient) {
  const packetBytes = buildPacket(type, text);
  if (type === TYPE_ECHO) {
    awaitingEcho.set(text, setTimeout(() => {
      if (stopWaitingEcho(text)) {
        console.log(`[ECHO] sem resposta de ${recipient} em ${ECHO_WAIT_TIME_MS / 1000} s: usuario inativo`);
        keyboard.prompt(true);
      }
    }, ECHO_WAIT_TIME_MS));
  }
  udpSocket.send(packetBytes, peer.port, peer.host, error => {
    if (error) {
      stopWaitingEcho(text);
      console.error(`Falha ao enviar para ${recipient}: ${error.message}`);
    } else if (type === TYPE_ECHO) {
      console.log(`[ECHO] enviado para ${recipient}; aguardando resposta`);
    } else {
      console.log(`[você → ${recipient}] ${text}`);
    }
    keyboard.prompt(true);
  });
}

/**
 * Trata todo datagrama UDP recebido. Ignora pacotes mal formados (tamanhos que
 * nao fecham ou tipo fora de 1 a 4). Se for ECHO: se fui eu que pedi, mostra que
 * o usuario esta ativo; se foi outro peer, devolve o mesmo pacote pra ele. Os
 * outros tipos so sao exibidos na tela.
 *
 * @param {Buffer} packetBytes bytes do datagrama recebido
 * @param {dgram.RemoteInfo} remote endereco e porta de quem enviou
 */
udpSocket.on('message', (packetBytes, remote) => {
  const type = packetBytes[0];
  const nicknameSize = packetBytes[1];
  if (packetBytes.length < 4 || nicknameSize < 1 || nicknameSize > 64 || packetBytes.length < 3 + nicknameSize
      || packetBytes.length !== 3 + nicknameSize + packetBytes[2 + nicknameSize] || type < TYPE_NORMAL || type > TYPE_ECHO) return;
  const sender = packetBytes.subarray(2, 2 + nicknameSize).toString('utf8');
  const message = packetBytes.subarray(3 + nicknameSize).toString('utf8');
  if (type === TYPE_ECHO) {
    if (stopWaitingEcho(message)) console.log(`[ECHO] resposta de ${remote.address}:${remote.port}: usuario ativo`);
    else udpSocket.send(packetBytes, remote.port, remote.address);
    keyboard.prompt(true);
    return;
  }
  console.log(`[${TYPE_NAMES[type]}] ${sender} (${remote.address}:${remote.port}): ${message}`);
  keyboard.prompt(true);
});
udpSocket.on('error', error => { console.error(error.message); process.exitCode = 1; });

/**
 * Conecta no PeerRegistry por TCP (se o host foi informado), manda o JOIN e
 * fica lendo as linhas do servidor: "ERROR ..." encerra, "PEERS n" comeca uma
 * lista nova e cada "PEER apelido(base64) ip porta" entra nessa lista. Quando
 * a lista completa chega, chama updatePeers().
 *
 * @returns {void} nao faz nada se nao tiver host de registro
 */
function connectRegistry() {
  if (!registryHost) return;
  // O registro deve informar endereços IPv4, pois o socket do chat é udp4.
  registryConnection = net.createConnection({ host: registryHost, port: Number(registryPortText || 9002), family: 4 });
  let receivedText = '';
  registryConnection.on('connect', () => registryConnection.write(`JOIN ${nicknameBytes.toString('base64')} ${localPort}\n`));
  registryConnection.on('data', chunk => {
    receivedText += chunk.toString('utf8');
    let lineEnd;
    while ((lineEnd = receivedText.indexOf('\n')) !== -1) {
      const line = receivedText.slice(0, lineEnd).trim();
      receivedText = receivedText.slice(lineEnd + 1);
      if (line.startsWith('ERROR ')) {
        console.error(line);
        registryConnection.end();
      } else if (line.startsWith('PEERS ')) {
        peerLinesRemaining = Number(line.slice(6));
        incomingPeerList = new Map();
        if (peerLinesRemaining === 0) updatePeers();
      } else if (line.startsWith('PEER ') && peerLinesRemaining > 0) {
        const [, encodedNickname, peerHost, peerPort] = line.split(' ');
        incomingPeerList.set(Buffer.from(encodedNickname, 'base64').toString('utf8'), { host: peerHost, port: Number(peerPort) });
        if (--peerLinesRemaining === 0) updatePeers();
      }
    }
  });
  registryConnection.on('error', error => console.error(`Registro TCP: ${error.message}`));
  registryConnection.on('close', () => console.log('Registro TCP desconectado'));
}

/**
 * Troca a lista de peers conhecidos pela lista nova que chegou do registro
 * (tirando o proprio apelido) e mostra quem esta online.
 *
 * @returns {void}
 */
function updatePeers() {
  knownPeers.clear();
  for (const [peerNickname, peer] of incomingPeerList) if (peerNickname !== nickname) knownPeers.set(peerNickname, peer);
  console.log('Online: ' + ([...knownPeers.keys()].join(', ') || '(ninguém)'));
}

const keyboard = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
udpSocket.bind(localPort, () => {
  console.log(`UDP na porta ${localPort}. /add apelido host porta | /peers | /to apelido texto | /emoji apelido emoji | /url apelido URL | /echo apelido | /quit`);
  connectRegistry();
  keyboard.prompt();
});

/**
 * Trata cada linha digitada no teclado. Comandos (maiusculas ou minusculas):
 * /add (cadastra um peer na mao), /peers (lista), /to, /emoji, /url e /echo
 * (enviam pro peer) e /quit (sai). Erros de uso aparecem na tela sem derrubar
 * o programa.
 *
 * @param {string} line linha digitada pelo usuario
 */
keyboard.on('line', line => {
  const [typedCommand = '', targetNickname, ...otherWords] = line.trim().split(/\s+/);
  const command = typedCommand.toLowerCase();
  try {
    if (command === '/add') {
      const [peerHost, peerPortText] = otherWords;
      const peerPort = Number(peerPortText);
      if (!targetNickname || !peerHost || !Number.isInteger(peerPort) || peerPort < 1 || peerPort > 65535) throw new Error('Use /add apelido host porta');
      knownPeers.set(targetNickname, { host: peerHost, port: peerPort });
    } else if (command === '/peers') {
      console.log([...knownPeers].map(([peerNickname, peer]) => `${peerNickname} ${peer.host}:${peer.port}`).join('\n') || '(ninguém)');
    } else if (['/to', '/emoji', '/url', '/echo'].includes(command)) {
      const peer = knownPeers.get(targetNickname);
      if (!peer) throw new Error('Peer desconhecido; use /peers ou /add');
      const type = { '/to': TYPE_NORMAL, '/emoji': TYPE_EMOJI, '/url': TYPE_URL, '/echo': TYPE_ECHO }[command];
      const message = type === TYPE_ECHO ? crypto.randomBytes(8).toString('hex') : otherWords.join(' ');
      if (!message) throw new Error('Mensagem vazia');
      if (type === TYPE_URL && !isValidUrl(message)) throw new Error('URL inválida (ex.: https://exemplo.com)');
      sendMessage(peer, type, message, targetNickname);
    } else if (command === '/quit') {
      keyboard.close();
      return;
    } else if (line.trim()) console.log('Comando desconhecido');
  } catch (error) { console.error(error.message); }
  keyboard.prompt();
});

/**
 * Ao fechar o teclado (/quit ou fim da entrada), cancela os ECHOs pendentes,
 * encerra a conexao com o registro e fecha o socket UDP.
 */
keyboard.on('close', () => {
  for (const echoText of [...awaitingEcho.keys()]) stopWaitingEcho(echoText);
  registryConnection?.end();
  udpSocket.close();
  process.stdin.pause();
});
