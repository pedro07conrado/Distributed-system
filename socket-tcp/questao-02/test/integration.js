/*
 * Arquivo: integration.js
 * Descricao: teste de integracao do servidor de arquivos TCP da questao 2. Sobe o
 *            FileServer numa pasta temporaria e, pelo cliente, envia arquivos,
 *            lista, baixa, substitui e apaga, conferindo cada resposta e se o
 *            arquivo baixado e identico ao enviado.
 * Autor: Pedro Conrado
 * Data de criacao: 27/11/2026
 * Atualizacoes: 28/11/2026
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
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
 * Roda o cliente numa pasta, manda as linhas pelo teclado (stdin) e espera ele
 * terminar.
 *
 * @param {string} workingDirectory pasta onde o cliente roda (os downloads vao pra ela)
 * @param {number} port porta do servidor
 * @param {string[]} lines comandos digitados, um por linha
 * @returns {Promise<string>} tudo que o cliente escreveu na tela
 */
function runClient(workingDirectory, port, lines) {
  return new Promise((resolve, reject) => {
    const client = spawn(process.execPath, [clientFile, '127.0.0.1', String(port)], { cwd: workingDirectory });
    let output = '';
    client.stdout.on('data', chunk => output += chunk);
    client.stderr.on('data', chunk => output += chunk);
    client.on('error', reject);
    client.on('exit', code => code === 0 ? resolve(output) : reject(new Error(output)));
    client.stdin.end(lines.join('\n') + '\n');
  });
}

/**
 * Executa o cenario: cria os arquivos, sobe o servidor, roda os comandos e
 * confere respostas e conteudo. No final sempre para o servidor e apaga a pasta
 * temporaria.
 *
 * @returns {Promise<void>} rejeita se alguma verificacao falhar
 */
async function main() {
  const workingDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'tcp-files-test-'));
  const port = await freeTcpPort();
  const server = spawn('java', ['-cp', path.join(root, 'out'), 'FileServer', String(port)], { cwd: workingDirectory });
  let serverOutput = '';
  server.stdout.on('data', chunk => serverOutput += chunk);
  server.stderr.on('data', chunk => serverOutput += chunk);
  try {
    for (let attempt = 0; attempt < 50 && !serverOutput.includes('ouvindo'); attempt++)
      await new Promise(resolve => setTimeout(resolve, 100));
    assert.match(serverOutput, /ouvindo/, 'servidor não iniciou');

    const localDirectory = path.join(workingDirectory, 'local');
    await fs.mkdir(localDirectory);
    const bigContent = crypto.randomBytes(1024 * 1024);
    await fs.writeFile(path.join(localDirectory, 'grande.bin'), bigContent);
    await fs.writeFile(path.join(localDirectory, 'ola.txt'), 'versao 1');

    const firstOutput = await runClient(workingDirectory, port, [
      `ADDFILE ${path.join(localDirectory, 'grande.bin')}`,  // -> SUCCESS
      `addfile ${path.join(localDirectory, 'ola.txt')}`,     // minusculas -> SUCCESS
      'GETFILESLIST',                                        // -> grande.bin, ola.txt
      'getfile grande.bin',                                  // -> Salvo em ...
      'GETFILE nao-existe.txt',                              // -> ERROR
      'EXIT',
    ]);
    assert.match(firstOutput, /SUCCESS[\s\S]*SUCCESS[\s\S]*2 arquivo\(s\):\s*- grande\.bin\s*- ola\.txt[\s\S]*Salvo em[\s\S]*ERROR/);
    assert.deepEqual(await fs.readFile(path.join(workingDirectory, 'downloads', 'grande.bin')), bigContent, 'download difere do original');

    await fs.writeFile(path.join(localDirectory, 'ola.txt'), 'versao 2');
    const secondOutput = await runClient(workingDirectory, port, [
      `ADDFILE ${path.join(localDirectory, 'ola.txt')}`,  // ja existe -> substitui (SUCCESS)
      'GETFILE ola.txt',
      'DELETE ola.txt',                                   // -> SUCCESS
      'DELETE ola.txt',                                   // nao existe mais -> ERROR
      'EXIT',
    ]);
    assert.match(secondOutput, /SUCCESS[\s\S]*Salvo em[\s\S]*SUCCESS[\s\S]*ERROR/);
    assert.equal(await fs.readFile(path.join(workingDirectory, 'downloads', 'ola.txt'), 'utf8'), 'versao 2');

    // requisicao invalida (tipo errado): o servidor responde ERROR e fecha
    const rawSocket = net.createConnection({ host: '127.0.0.1', port });
    const rawAnswer = await new Promise((resolve, reject) => {
      let received = Buffer.alloc(0);
      rawSocket.on('connect', () => rawSocket.write(Buffer.from([9, 1, 0])));
      rawSocket.on('data', chunk => received = Buffer.concat([received, chunk]));
      rawSocket.on('close', () => resolve(received));
      rawSocket.on('error', reject);
    });
    assert.deepEqual([...rawAnswer], [2, 1, 2]);

    console.log('ADDFILE, GETFILESLIST, GETFILE, DELETE, substituicao e requisicao invalida: OK');
  } finally {
    if (server.exitCode === null) {
      const stopped = new Promise(resolve => server.once('exit', resolve));
      server.kill();
      await stopped;
    }
    await fs.rm(workingDirectory, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
