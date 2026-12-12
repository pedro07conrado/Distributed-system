/*
 * Arquivo: integration.js
 * Descricao: teste de integracao do chat P2P (questao 1). Sobe o PeerRegistry e
 *            dois clientes (alice e bob) em portas livres, troca mensagem, emoji,
 *            URL e ECHO, confere que URL invalida nao e enviada, que ECHO sem
 *            resposta avisa "usuario inativo" e que a lista de online atualiza
 *            quando alguem sai.
 * Autor: Pedro Conrado
 * Data de criacao: 07/10/2026
 * Atualizacoes: 12/10/2026
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const dgram = require('node:dgram');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const clientFile = path.join(root, 'client', 'client.js');

/**
 * Descobre uma porta TCP livre: abre uma porta qualquer, anota o numero e fecha.
 *
 * @returns {Promise<number>} numero da porta TCP que estava livre
 */
async function tcpPort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

/**
 * Descobre uma porta UDP livre: abre uma porta qualquer, anota o numero e fecha.
 *
 * @returns {Promise<number>} numero da porta UDP que estava livre
 */
async function udpPort() {
  const socket = dgram.createSocket('udp4');
  await new Promise(resolve => socket.bind(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  socket.close();
  return port;
}

/**
 * Acompanha tudo que um processo filho escreve (stdout e stderr) e permite
 * esperar ate aparecer um texto.
 *
 * @param {import('node:child_process').ChildProcess} child processo que vai ser observado
 * @returns {{output: function(): string, until: function(RegExp, number=): Promise<void>}}
 *          output() devolve o texto acumulado; until(padrao, limiteMs) espera ate
 *          limiteMs (padrao 5 segundos) o padrao aparecer e lanca Error se nao aparecer
 */
function watch(child) {
  let output = '';
  child.stdout.on('data', chunk => output += chunk);
  child.stderr.on('data', chunk => output += chunk);
  return {
    output: () => output,
    async until(pattern, timeoutMs = 5000) {
      for (let attempt = 0; attempt < timeoutMs / 100; attempt++) {
        if (pattern.test(output)) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw new Error(`Não apareceu ${pattern}: ${output}`);
    },
  };
}

/**
 * Encerra um processo filho (se ainda estiver rodando) e espera ele sair.
 *
 * @param {import('node:child_process').ChildProcess} [child] processo a encerrar
 * @returns {Promise<void>} resolve quando o processo terminou
 */
async function stop(child) {
  if (child && child.exitCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await exited;
  }
}

/**
 * Executa o cenario do teste: registro + alice + bob, troca de mensagens, ECHO
 * e saida da alice. No final sempre encerra os processos.
 *
 * @returns {Promise<void>} rejeita se alguma verificacao falhar
 */
async function main() {
  const registryPort = await tcpPort();
  const alicePort = await udpPort();
  const bobPort = await udpPort();
  const server = spawn('java', ['-cp', path.join(root, 'out'), 'PeerRegistry', String(registryPort)]);
  let alice, bob;
  try {
    await watch(server).until(/Lista de peers TCP/);
    alice = spawn(process.execPath, [clientFile, 'alice', String(alicePort), 'localhost', String(registryPort)], { stdio: 'pipe' });
    const aliceLog = watch(alice);
    await aliceLog.until(/Online: \(ninguém\)/);
    bob = spawn(process.execPath, [clientFile, 'bob', String(bobPort), 'localhost', String(registryPort)], { stdio: 'pipe' });
    const bobLog = watch(bob);
    await aliceLog.until(/Online: bob/);
    await bobLog.until(/Online: alice/);
    alice.stdin.write('/to bob teste UDP\n');
    alice.stdin.write('/emoji bob 😀\n');
    alice.stdin.write('/url bob https://example.com\n');
    alice.stdin.write('/echo bob\n');
    await aliceLog.until(/\[você → bob\] teste UDP/);
    await bobLog.until(/\[mensagem\] alice .*teste UDP/);
    await bobLog.until(/\[emoji\] alice .*😀/);
    await bobLog.until(/\[URL\] alice .*https:\/\/example.com/);
    await aliceLog.until(/\[ECHO\] resposta.*usuario ativo/);
    // URL invalida nao pode ser enviada
    alice.stdin.write('/url bob isso-nao-e-url\n');
    await aliceLog.until(/URL inválida/);
    assert.doesNotMatch(bobLog.output(), /isso-nao-e-url/);
    // ECHO pra um peer que nao existe: depois de 10 s avisa que esta inativo
    const ghostPort = await udpPort();
    alice.stdin.write(`/add fantasma 127.0.0.1 ${ghostPort}\n`);
    alice.stdin.write('/echo fantasma\n');
    await aliceLog.until(/\[ECHO\] sem resposta de fantasma .*usuario inativo/, 12000);
    alice.stdin.end('/quit\n');
    await bobLog.until(/Online: \(ninguém\)/);
    if (alice.exitCode === null) {
      await Promise.race([
        new Promise(resolve => alice.once('exit', resolve)),
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Alice não encerrou: ${aliceLog.output()}`)), 3000)),
      ]);
    }
    assert.equal(alice.exitCode, 0);
    console.log('Chat, ECHO (ativo e inativo), validação de URL e atualização da lista: OK');
  } finally {
    await stop(alice);
    await stop(bob);
    await stop(server);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
