/*
   Descricao: cliente de terminal (Node.js) do gerenciamento de filmes. Mostra o
              menu, pergunta os dados, chama a funcao remota e mostra a resposta.
              A parte gRPC fica em connection.js.
              Uso: node client/client.js [host] [porta]
   Autor: Pedro Conrado
   Data de criacao: 17/12/2026
   Ultima atualizacao: 17/12/2026
*/

const readline = require("node:readline");                        // le o teclado
const { createStub, call, statusName } = require("./connection"); // chamadas gRPC

const MENU = `
========= Filmes Mflix (gRPC) =========
1 - Cadastrar filme
2 - Buscar filme por codigo
3 - Atualizar filme
4 - Excluir filme
5 - Listar filmes por ator
6 - Listar filmes por categoria
0 - Sair
=======================================`;

/* Erro usado quando o teclado e fechado (Ctrl+C ou fim da entrada). */
class InputClosed extends Error {}

/* ---------- 1. Chamadas remotas (a parte principal) ---------- */

/*
   Faz a chamada remota da opcao escolhida e mostra a resposta.
   Entrada: stub = objeto com as funcoes do servidor; option = opcao do menu;
            ask = funcao que pergunta no teclado.
   Saida: nenhuma. Se o servidor devolver erro, o main trata.
*/
async function callServer(stub, option, ask) {
  switch (option) {
    case "1": // CREATE
      printReply(await call(stub, "CreateMovie", await askMovie(ask, false)), false);
      break;
    case "2": // READ
      printReply(await call(stub, "GetMovie", { id: await ask("Codigo do filme: ") }), false);
      break;
    case "3": { // UPDATE: o id diz qual filme, o resto diz o que muda
      const id = await ask("Codigo do filme: ");
      const movie = await askMovie(ask, true);
      printReply(await call(stub, "UpdateMovie", { id, ...movie }), false);
      break;
    }
    case "4": // DELETE
      printReply(await call(stub, "DeleteMovie", { id: await ask("Codigo do filme: ") }), false);
      break;
    case "5":
      printReply(await call(stub, "ListByActor", { value: await ask("Nome do ator (completo): ") }), true);
      break;
    case "6":
      printReply(await call(stub, "ListByGenre", { value: await ask("Categoria (ex: Drama, Comedy, Action): ") }), true);
      break;
    default:
      console.log("Opcao invalida. Escolha de 0 a 6.");
  }
}

/* ---------- 2. Perguntas no teclado ---------- */

/*
   Prepara a leitura do teclado.
   Entrada: nenhuma.
   Saida: ask(pergunta) devolve o texto digitado; close() fecha o teclado.
*/
function createKeyboard() {
  const keyboard = readline.createInterface({ input: process.stdin, output: process.stdout });
  const lines = keyboard[Symbol.asyncIterator]();   // entrega uma linha por vez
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

/*
   Pergunta um numero inteiro.
   Entrada: ask; question = texto da pergunta.
   Saida: numero digitado, ou 0 se ficar em branco (0 = nao preenchido).
*/
async function askNumber(ask, question) {
  while (true) {
    const text = await ask(question);
    if (text === "") return 0;
    if (/^\d{1,9}$/.test(text)) return Number(text);   // ate 9 digitos cabe no int32
    console.log("Digite um numero inteiro de ate 9 digitos (ou deixe em branco).");
  }
}

/*
   Pergunta uma lista separada por virgula.
   Entrada: ask; question = texto da pergunta.
   Saida: lista sem itens vazios. Ex: "Drama, Comedy" -> ["Drama", "Comedy"].
*/
async function askList(ask, question) {
  return (await ask(question)).split(",").map((item) => item.trim()).filter(Boolean);
}

/*
   Pergunta os campos do filme. Quem valida os obrigatorios e o servidor.
   Entrada: ask; updating = true na atualizacao (em branco = nao muda).
   Saida: objeto com os mesmos campos da mensagem Movie do .proto.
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

/* ---------- 3. Mostrar na tela ---------- */

/*
   Mostra a resposta do servidor.
   Entrada: reply = MovieReply (message + movies);
            asList = true mostra uma linha por filme, false mostra todos os campos.
   Saida: nenhuma.
*/
function printReply(reply, asList) {
  console.log(`\n${reply.message}`);
  for (const movie of reply.movies) {
    if (asList) console.log(`${movie.id} | ${movie.title} (${movie.year || "?"})`);
    else printMovie(movie);
  }
}

/*
   Mostra os campos preenchidos de um filme.
   Entrada: movie = filme recebido do servidor.
   Saida: nenhuma.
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

/*
   Mostra o erro devolvido pela chamada remota.
   Entrada: error = erro do gRPC (code = status, details = mensagem do servidor).
   Saida: nenhuma.
*/
function printError(error) {
  const status = statusName(error);
  // UNAVAILABLE vem do proprio gRPC: nao conseguiu falar com o servidor
  const message = status === "UNAVAILABLE"
    ? "Nao foi possivel falar com o servidor. Ele esta rodando?"
    : error.details;
  console.log(`\nErro [${status}]: ${message}`);
}

/* ---------- 4. Inicio do programa ---------- */

/*
   Repete: menu -> chamada remota -> resposta, ate escolher 0.
   Entrada: argv[2] = host (padrao 127.0.0.1), argv[3] = porta (padrao 50051).
   Saida: nenhuma.
*/
async function main() {
  const address = `${process.argv[2] || "127.0.0.1"}:${process.argv[3] || 50051}`;
  const stub = createStub(address);
  const keyboard = createKeyboard();
  console.log(`Cliente usando o servidor gRPC ${address}`);
  try {
    while (true) {
      console.log(MENU);
      const option = await keyboard.ask("Opcao: ");
      if (option === "0") break;
      try {
        await callServer(stub, option, keyboard.ask);
      } catch (error) {
        if (statusName(error) === undefined) throw error;   // nao e erro do gRPC
        printError(error);                                  // mostra e volta pro menu
      }
    }
  } catch (error) {
    if (!(error instanceof InputClosed)) throw error;
  } finally {
    keyboard.close();
    stub.close();   // fecha a conexao com o servidor
  }
  console.log("Ate mais!");
}

main().catch((error) => {
  console.error(`Erro: ${error.message}`);
  process.exitCode = 1;
});
