/*
 * Arquivo: integration.js
 * Descricao: teste de integracao do servidor TCP da questao 1. Sobe o TcpServer
 *            numa porta livre, roda o cliente mandando uma sequencia de comandos
 *            (inclusive em minusculas, senha errada e tentativa de sair da home)
 *            e confere as respostas.
 * Autor: Pedro Conrado
 * Data de criacao: 27/11/2026
 * Atualizacoes: 28/11/2026
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const clientFile = path.join(root, 'client', 'client.js');

/**
 * Descobre uma porta TCP livre: abre uma porta qualquer, anota o numero e fecha.
 *
 * @returns {Promise<number>} numero da porta TCP que estava livre
 */
async function freeTcpPort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

/**
 * Roda o cliente, manda as linhas pelo teclado (stdin) e espera ele terminar.
 *
 * @param {number} port porta do servidor
 * @param {string[]} lines comandos digitados, um por linha
 * @returns {Promise<string>} tudo que o cliente escreveu na tela
 */
function runClient(port, lines) {
  return new Promise((resolve, reject) => {
    const client = spawn(process.execPath, [clientFile, '127.0.0.1', String(port)], { cwd: root });
    let output = '';
    client.stdout.on('data', chunk => output += chunk);
    client.stderr.on('data', chunk => output += chunk);
    client.on('error', reject);
    client.on('exit', code => code === 0 ? resolve(output) : reject(new Error(output)));
    client.stdin.end(lines.join('\n') + '\n');
  });
}

/**
 * Executa o cenario: sobe o servidor, roda os comandos e confere a ordem das
 * respostas. No final sempre para o servidor.
 *
 * @returns {Promise<void>} rejeita se alguma resposta vier diferente do esperado
 */
async function main() {
  const port = await freeTcpPort();
  const server = spawn('java', ['-cp', path.join(root, 'out'), 'TcpServer', String(port)], { cwd: root });
  let serverOutput = '';
  server.stdout.on('data', chunk => serverOutput += chunk);
  server.stderr.on('data', chunk => serverOutput += chunk);
  try {
    for (let attempt = 0; attempt < 50 && !serverOutput.includes('ouvindo'); attempt++)
      await new Promise(resolve => setTimeout(resolve, 100));
    assert.match(serverOutput, /ouvindo/, 'servidor não iniciou');

    const output = await runClient(port, [
      'GETFILES',                    // antes do login -> ERROR
      'CONNECT alice, senhaerrada',  // senha errada -> ERROR
      'connect alice, teste123',     // minusculas -> SUCCESS
      'pwd',                         // -> /
      'getdirs',                     // -> documentos
      'CHDIR documentos',            // -> SUCCESS
      'PWD',                         // -> /documentos
      'GETFILES',                    // -> anotacoes.txt
      'CHDIR ../..',                 // sair da home -> ERROR
      'CHDIR /',                     // volta pra raiz -> SUCCESS
      'PWD',                         // -> /
      'exit',
    ]);
    const answers = output.split(/\r?\n/).map(line => line.replace(/^(> )+/, '').trim()).filter(Boolean).slice(1);
    assert.deepEqual(answers, [
      'ERROR',
      'ERROR',
      'SUCCESS',
      '/',
      '1 item(ns):', '- documentos',
      'SUCCESS',
      '/documentos',
      '1 item(ns):', '- anotacoes.txt',
      'ERROR',
      'SUCCESS',
      '/',
    ]);
    console.log('CONNECT, PWD, CHDIR, GETFILES, GETDIRS e EXIT: OK');
  } finally {
    if (server.exitCode === null) {
      const stopped = new Promise(resolve => server.once('exit', resolve));
      server.kill();
      await stopped;
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
