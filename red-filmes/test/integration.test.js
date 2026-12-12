/*
 * Arquivo: integration.test.js
 * Descricao: teste de integracao (npm test). Sobe o servidor Python numa porta
 *            livre usando uma base temporaria do MongoDB (nunca a sample_mflix)
 *            e testa pelo cliente Node.js tudo que a atividade pede: CRUD,
 *            listagem por ator e por categoria, e os erros de codigo
 *            inexistente e de campo vazio. Tambem roda o menu do cliente de
 *            verdade, digitando as opcoes. No fim apaga a base temporaria.
 * Autor: Pedro Conrado Negreiro
 * Data de criacao: 19/11/2026
 * Atualizacoes: 27/11/2026
 */

const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const net = require("node:net");
const path = require("node:path");
const { test } = require("node:test");
const { Connection, Operation } = require("../client/connection");

const root = path.resolve(__dirname, "..");
const python = path.join(root, ".venv", "Scripts", "python.exe");
const database = "red_filmes_test_" + randomBytes(6).toString("hex");
const env = { ...process.env, MONGODB_DATABASE: database, PYTHONIOENCODING: "utf-8" };

const MOVIE = {
  title: "Filme de Teste", year: 2026, runtime: 90, plot: "Sinopse de teste.",
  genres: ["Drama"], cast: ["Ator Teste Unico", "Atriz Teste"], directors: ["Diretor Teste"],
  countries: ["Brazil"], type: "movie", released: "2026-11-27",
};

/**
 * Descobre uma porta TCP livre: abre uma porta qualquer, anota o numero e fecha.
 *
 * @returns {Promise<number>} numero da porta que estava livre
 */
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/**
 * Sobe o servidor Python apontando pra base de teste e espera ele ficar pronto.
 *
 * @param {number} port porta TCP do servidor
 * @returns {Promise<import('node:child_process').ChildProcess>} processo do servidor
 */
function startServer(port) {
  const server = spawn(python, ["-u", "server/server.py", "--port", String(port)], { cwd: root, env });
  return new Promise((resolve, reject) => {
    let output = "";
    server.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.includes("filmes")) resolve(server);
    });
    server.on("exit", () => reject(new Error("Servidor nao iniciou: " + output)));
  });
}

/**
 * Roda o cliente de verdade (menu), digitando as linhas pelo teclado (stdin).
 *
 * @param {number} port porta do servidor
 * @param {string[]} lines linhas digitadas, uma por pergunta
 * @returns {Promise<string>} tudo que o cliente mostrou na tela
 */
function runMenu(port, lines) {
  return new Promise((resolve, reject) => {
    const client = spawn(process.execPath, ["client/client.js", "127.0.0.1", String(port)], { cwd: root });
    let output = "";
    client.stdout.on("data", (chunk) => output += chunk);
    client.stderr.on("data", (chunk) => output += chunk);
    client.on("exit", (code) => code === 0 ? resolve(output) : reject(new Error(output)));
    client.stdin.end(lines.join("\n") + "\n");
  });
}

test("servidor Python + cliente Node.js com MongoDB", { timeout: 60000 }, async (t) => {
  const port = await freePort();
  const server = await startServer(port);
  const connection = await Connection.open("127.0.0.1", port);
  try {
    let id;

    await t.test("cadastrar e buscar", async () => {
      const created = await connection.send({ operation: Operation.CREATE, movie: MOVIE });
      assert.equal(created.status, "OK");
      id = created.movies[0].id;
      assert.match(id, /^[a-f0-9]{24}$/);
      const found = await connection.send({ operation: Operation.READ, id });
      assert.equal(found.status, "OK");
      assert.equal(found.movies[0].title, "Filme de Teste");
      assert.equal(found.movies[0].released, "2026-11-27");
    });

    await t.test("listar por ator e por categoria (sem diferenciar maiusculas)", async () => {
      const byActor = await connection.send({ operation: Operation.LIST_BY_ACTOR, filter: "ator teste unico" });
      assert.deepEqual(byActor.movies.map((movie) => movie.id), [id]);
      const byGenre = await connection.send({ operation: Operation.LIST_BY_GENRE, filter: "drama" });
      assert.ok(byGenre.movies.some((movie) => movie.id === id));
      const nobody = await connection.send({ operation: Operation.LIST_BY_ACTOR, filter: "Ninguem Existe" });
      assert.equal(nobody.status, "OK");
      assert.equal(nobody.movies.length, 0);
    });

    await t.test("atualizar so os campos preenchidos", async () => {
      const updated = await connection.send({ operation: Operation.UPDATE, id, movie: { title: "Titulo Novo" } });
      assert.equal(updated.status, "OK");
      assert.equal(updated.movies[0].title, "Titulo Novo");
      assert.equal(updated.movies[0].runtime, 90);
      assert.deepEqual(updated.movies[0].cast, MOVIE.cast);
    });

    await t.test("erros de campo vazio", async () => {
      const incomplete = await connection.send({ operation: Operation.CREATE, movie: { title: "So titulo", plot: "   " } });
      assert.equal(incomplete.status, "INVALID_ARGUMENT");
      assert.match(incomplete.message, /ano, duracao, sinopse, categorias, elenco, diretores, paises, tipo/);
      const nothing = await connection.send({ operation: Operation.UPDATE, id, movie: {} });
      assert.equal(nothing.status, "INVALID_ARGUMENT");
      const noActor = await connection.send({ operation: Operation.LIST_BY_ACTOR, filter: "  " });
      assert.equal(noActor.status, "INVALID_ARGUMENT");
      const noId = await connection.send({ operation: Operation.READ, id: "" });
      assert.equal(noId.status, "INVALID_ARGUMENT");
      const badDate = await connection.send({ operation: Operation.UPDATE, id, movie: { released: "27/11/2026" } });
      assert.equal(badDate.status, "INVALID_ARGUMENT");
    });

    await t.test("erros de codigo inexistente ou invalido", async () => {
      const invalid = await connection.send({ operation: Operation.READ, id: "abc" });
      assert.equal(invalid.status, "INVALID_ARGUMENT");
      const deleted = await connection.send({ operation: Operation.DELETE, id });
      assert.equal(deleted.status, "OK");
      for (const operation of [Operation.READ, Operation.DELETE]) {
        const missing = await connection.send({ operation, id });
        assert.equal(missing.status, "NOT_FOUND");
      }
      const missingUpdate = await connection.send({ operation: Operation.UPDATE, id, movie: { title: "X" } });
      assert.equal(missingUpdate.status, "NOT_FOUND");
      const noOperation = await connection.send({});
      assert.equal(noOperation.status, "INVALID_ARGUMENT");
    });

    await t.test("menu do cliente: cadastrar, listar por ator e sair", async () => {
      const output = await runMenu(port, [
        "1", "Filme do Menu", "2025", "100", "Sinopse do menu", "", "Comedy",
        "Ator Do Menu", "Diretor Do Menu", "Brazil", "", "", "movie",
        "5", "ator do menu",
        "0",
      ]);
      assert.match(output, /Filme cadastrado\./);
      assert.match(output, /1 filme\(s\) encontrado\(s\)\.\s+[a-f0-9]{24} \| Filme do Menu \(2025\)/);
      assert.match(output, /Ate mais!/);
    });
  } finally {
    connection.close();
    server.kill();
    execFileSync(python, ["test/drop_test_database.py", database], { cwd: root, env });
  }
});
