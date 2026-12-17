/*
 * Arquivo: client.js
 * Descricao: cliente de terminal (Node.js) do gerenciamento de filmes. Mostra
 *            um menu, pergunta os dados campo a campo, envia o pedido pro
 *            servidor (Protobuf via TCP) e mostra a resposta ou o erro.
 *            Uso: node client/client.js [host] [porta]
 * Autor: Pedro Conrado Negreiro
 * Data de criacao: 19/11/2026
 * Atualizacoes: 27/11/2026
 */

const readline = require("node:readline");
const { Connection, Operation } = require("./connection");

const MENU = `
========= Filmes Mflix =========
1 - Cadastrar filme
2 - Buscar filme por codigo
3 - Atualizar filme
4 - Excluir filme
5 - Listar filmes por ator
6 - Listar filmes por categoria
0 - Sair
================================`;

/** Erro usado quando a entrada do teclado acaba (Ctrl+C / fim do arquivo). */
class InputClosed extends Error {}

/**
 * Cria a funcao que pergunta algo e le uma linha do teclado.
 *
 * @returns {{ask: function(string): Promise<string>, close: function(): void}}
 *          ask(pergunta) devolve o texto digitado (sem espacos nas pontas) e
 *          lanca InputClosed se a entrada acabar; close() fecha o teclado
 */
function createKeyboard() {
  const keyboard = readline.createInterface({ input: process.stdin, output: process.stdout });
  const lines = keyboard[Symbol.asyncIterator]();
  return {
    async ask(question) {
      process.stdout.write(question);
      const { value, done } = await lines.next();
      if (done) throw new InputClosed();
      return value.trim();
    },
    close: () => keyboard.close(),
  };
}

/**
 * Pergunta um numero inteiro. Enter vazio vale 0 (campo nao preenchido).
 *
 * @param {function(string): Promise<string>} ask funcao de pergunta
 * @param {string} question texto da pergunta
 * @returns {Promise<number>} numero digitado, ou 0 se ficar em branco
 */
async function askNumber(ask, question) {
  while (true) {
    const text = await ask(question);
    if (text === "") return 0;
    if (/^\d+$/.test(text)) return Number(text);
    console.log("Digite um numero inteiro (ou deixe em branco).");
  }
}

/**
 * Pergunta uma lista separada por virgula (ex: "Drama, Comedy").
 *
 * @param {function(string): Promise<string>} ask funcao de pergunta
 * @param {string} question texto da pergunta
 * @returns {Promise<string[]>} itens digitados, sem espacos e sem itens vazios
 */
async function askList(ask, question) {
  return (await ask(question)).split(",").map((item) => item.trim()).filter(Boolean);
}

/**
 * Pergunta os campos de um filme, um por um. No cadastro o servidor confere os
 * obrigatorios; na atualizacao, campo em branco mantem o valor atual.
 *
 * @param {function(string): Promise<string>} ask funcao de pergunta
 * @param {boolean} updating true na atualizacao (muda os textos de ajuda)
 * @returns {Promise<object>} objeto Movie pro Protobuf
 */
async function askMovie(ask, updating) {
  const optional = updating ? "" : " (opcional)";
  if (updating) console.log("Deixe em branco os campos que nao quer alterar.");
  return {
    title: await ask("Titulo: "),
    year: await askNumber(ask, "Ano: "),
    runtime: await askNumber(ask, "Duracao em minutos: "),
    plot: await ask("Sinopse: "),
    fullplot: await ask(`Sinopse completa${optional}: `),
    genres: await askList(ask, "Categorias (separe por virgula): "),
    cast: await askList(ask, "Elenco (separe por virgula): "),
    directors: await askList(ask, "Diretores (separe por virgula): "),
    countries: await askList(ask, "Paises (separe por virgula): "),
    rated: await ask(`Classificacao, ex: PG-13${optional}: `),
    released: await ask(`Data de lancamento AAAA-MM-DD${optional}: `),
    type: await ask("Tipo (movie ou series): "),
  };
}

/**
 * Mostra todos os campos preenchidos de um filme.
 *
 * @param {object} movie filme decodificado do Response
 * @returns {void}
 */
function printMovie(movie) {
  const lines = [
    ["Codigo", movie.id],
    ["Titulo", movie.title],
    ["Ano", movie.year || ""],
    ["Duracao", movie.runtime ? `${movie.runtime} min` : ""],
    ["Categorias", movie.genres.join(", ")],
    ["Elenco", movie.cast.join(", ")],
    ["Diretores", movie.directors.join(", ")],
    ["Paises", movie.countries.join(", ")],
    ["Classificacao", movie.rated],
    ["Lancamento", movie.released],
    ["Tipo", movie.type],
    ["Sinopse", movie.plot],
    ["Sinopse completa", movie.fullplot],
    ["Atualizado em", movie.lastupdated],
  ];
  console.log("");
  for (const [label, value] of lines) {
    if (value !== "") console.log(`${label.padEnd(17)}: ${value}`);
  }
}

/**
 * Mostra a resposta do servidor: o erro (status e mensagem) ou a mensagem de
 * sucesso com os filmes.
 *
 * @param {object} response Response decodificado
 * @param {boolean} asList true pra mostrar um filme por linha (listagens);
 *        false pra mostrar todos os campos de cada filme
 * @returns {void}
 */
function printResponse(response, asList) {
  if (response.status !== "OK") {
    console.log(`\nErro [${response.status}]: ${response.message}`);
    return;
  }
  console.log(`\n${response.message}`);
  for (const movie of response.movies) {
    if (asList) console.log(`${movie.id} | ${movie.title} (${movie.year || "?"})`);
    else printMovie(movie);
  }
}

/**
 * Monta o Request da opcao escolhida, perguntando o que precisar.
 *
 * @param {string} option opcao do menu ("1" a "6")
 * @param {function(string): Promise<string>} ask funcao de pergunta
 * @returns {Promise<object|null>} dados do Request, ou null se a opcao for invalida
 */
// monta a solicitação (Request) com base na opção escolhida pelo usuário
async function buildRequest(option, ask) {
  switch (option) {
    case "1":
      return { operation: Operation.CREATE, movie: await askMovie(ask, false) };
    case "2":
      return { operation: Operation.READ, id: await ask("Codigo do filme: ") };
    case "3": {
      const id = await ask("Codigo do filme: ");
      return { operation: Operation.UPDATE, id, movie: await askMovie(ask, true) };
    }
    case "4":
      return { operation: Operation.DELETE, id: await ask("Codigo do filme: ") };
    case "5":
      return { operation: Operation.LIST_BY_ACTOR, filter: await ask("Nome do ator (completo): ") };
    case "6":
      return { operation: Operation.LIST_BY_GENRE, filter: await ask("Categoria (ex: Drama, Comedy, Action): ") };
    default:
      return null;
  }
}

/**
 * Funcao principal: conecta no servidor e repete menu -> pedido -> resposta
 * ate o usuario escolher 0.
 *
 * Parametros de linha de comando: argv[2] = host (padrao 127.0.0.1) e
 * argv[3] = porta (padrao 9004).
 *
 * @returns {Promise<void>}
 */
async function main() {
  const host = process.argv[2] || "127.0.0.1";
  const port = Number(process.argv[3] || 9004);
  const connection = await Connection.open(host, port);
  const keyboard = createKeyboard();
  console.log(`Conectado ao servidor ${host}:${port}`);
  try {
    while (true) {
      console.log(MENU);
      const option = await keyboard.ask("Opcao: ");
      if (option === "0") break;
      const request = await buildRequest(option, keyboard.ask);
      if (!request) {
        console.log("Opcao invalida. Escolha de 0 a 6.");
        continue;
      }
      const response = await connection.send(request);
      const isList = request.operation === Operation.LIST_BY_ACTOR || request.operation === Operation.LIST_BY_GENRE;
      printResponse(response, isList);
    }
  } catch (error) {
    if (!(error instanceof InputClosed)) throw error;
  } finally {
    keyboard.close();
    connection.close();
  }
  console.log("Ate mais!");
}

main().catch((error) => {
  console.error(`Erro: ${error.message}`);
  process.exitCode = 1;
});
