/*
 * Descricao: assinante de topicos em TypeScript (passo 5 da figura).
 *            Cada assinante tem uma fila propria e duravel (assinante.<nome>) ligada
 *            aos topicos q ele escolheu na exchange do classificador java. Como a fila
 *            fica no rabbit, a assinatura vale mesmo com o assinante desligado:
 *            quando ele volta recebe o q chegou.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 */

import amqp, { Channel, ConsumeMessage } from "amqplib";

import { EXCHANGE_TOPICOS, PREFIXO_FILA_ASSINANTE, TOPICOS_DISPONIVEIS, Tweet, URL_RABBITMQ } from "./config";

/** o q vem da linha de comando depois de interpretado */
interface ArgumentosAssinante {
  nome: string;
  topicosAssinar: string[];
  topicosCancelar: string[];
  apenasAssinar: boolean;
}

/**
 * Mostra como usa o programa e sai.
 *
 * @param mensagem erro pra mostrar antes do uso
 * @returns nunca retorna, encerra o processo
 */
function mostrarUsoESair(mensagem: string): never {
  console.error(mensagem);
  console.error("uso: node dist/assinante.js --nome <nome> [topicos...] [--cancelar topicos...] [--apenas-assinar]");
  console.error("topicos: " + TOPICOS_DISPONIVEIS.join(", "));
  process.exit(1);
}

/**
 * Confere se o topico existe. Se nao existir eu paro o programa.
 *
 * @param topico topico digitado
 * @returns o mesmo topico em minusculo
 */
function validarTopico(topico: string): string {
  const topicoMinusculo = topico.toLowerCase();
  if (!TOPICOS_DISPONIVEIS.includes(topicoMinusculo)) {
    mostrarUsoESair(`topico invalido: ${topico}`);
  }
  return topicoMinusculo;
}

/**
 * Le os argumentos na mao, nao precisa de lib pra isso.
 *
 * @param argumentos lista de argumentos (sem o node e o nome do script)
 * @returns argumentos ja separados
 */
function lerArgumentos(argumentos: string[]): ArgumentosAssinante {
  let nome = "";
  const topicosAssinar: string[] = [];
  const topicosCancelar: string[] = [];
  let apenasAssinar = false;
  let lendoCancelar = false;

  for (let indice = 0; indice < argumentos.length; indice++) {
    const argumento = argumentos[indice];
    if (argumento === "--nome" && indice + 1 < argumentos.length) {
      nome = argumentos[++indice];
    } else if (argumento === "--apenas-assinar") {
      apenasAssinar = true;
    } else if (argumento === "--cancelar") {
      lendoCancelar = true;
    } else if (lendoCancelar) {
      topicosCancelar.push(validarTopico(argumento));
    } else {
      topicosAssinar.push(validarTopico(argumento));
    }
  }

  if (!nome) {
    mostrarUsoESair("faltou o --nome");
  }
  return { nome, topicosAssinar, topicosCancelar, apenasAssinar };
}

/**
 * Cria a fila do assinante (se nao existir) e liga ela em cada topico.
 * E aq q a assinatura e registrada no servico de mensagens.
 *
 * @param canal canal aberto
 * @param nomeAssinante nome do assinante
 * @param topicos topicos q ele quer receber
 * @returns nome da fila do assinante
 */
async function assinarTopicos(canal: Channel, nomeAssinante: string, topicos: string[]): Promise<string> {
  const fila = PREFIXO_FILA_ASSINANTE + nomeAssinante;
  await canal.assertQueue(fila, { durable: true });
  for (const topico of topicos) {
    await canal.bindQueue(fila, EXCHANGE_TOPICOS, topico);
  }
  return fila;
}

/**
 * Tira a ligacao da fila do assinante com os topicos passados.
 *
 * @param canal canal aberto
 * @param fila fila do assinante
 * @param topicos topicos q ele nao quer mais
 * @returns nada
 */
async function cancelarTopicos(canal: Channel, fila: string, topicos: string[]): Promise<void> {
  for (const topico of topicos) {
    await canal.unbindQueue(fila, EXCHANGE_TOPICOS, topico);
  }
}

/**
 * Callback de quando chega tweet de um topico assinado. So imprime na tela e confirma.
 *
 * @param canal canal aberto (pra dar o ack)
 * @param mensagem msg q chegou do rabbit (null quando a fila e cancelada)
 * @returns nada
 */
function mostrarTweet(canal: Channel, mensagem: ConsumeMessage | null): void {
  if (mensagem === null) {
    return;
  }
  try {
    const tweet: Tweet = JSON.parse(mensagem.content.toString("utf-8"));
    const topico = tweet.topico ?? mensagem.fields.routingKey;
    console.log(`[${topico}] @${tweet.usuario}: ${tweet.texto}`);
  } catch {
    // se vier lixo eu so aviso, nao vou travar o assinante por isso
    console.log("msg invalida, descartada");
  }
  canal.ack(mensagem);
}

/**
 * Ponto de entrada. Registra a assinatura e fica recebendo os tweets ate dar Ctrl+C.
 * Com --apenas-assinar ele so registra e sai (pra mostrar a assinatura previa).
 *
 * @returns nada
 */
async function main(): Promise<void> {
  const argumentos = lerArgumentos(process.argv.slice(2));

  const conexao = await amqp.connect(URL_RABBITMQ);
  const canal = await conexao.createChannel();
  // mesma declaracao do classificador java, tanto faz quem sobe primeiro
  await canal.assertExchange(EXCHANGE_TOPICOS, "topic", { durable: true });

  const fila = await assinarTopicos(canal, argumentos.nome, argumentos.topicosAssinar);
  if (argumentos.topicosCancelar.length > 0) {
    await cancelarTopicos(canal, fila, argumentos.topicosCancelar);
    console.log(`[${argumentos.nome}] cancelou: ${argumentos.topicosCancelar.join(", ")}`);
  }
  if (argumentos.topicosAssinar.length > 0) {
    console.log(`[${argumentos.nome}] assinou: ${argumentos.topicosAssinar.join(", ")} (fila ${fila})`);
  }

  if (argumentos.apenasAssinar) {
    await conexao.close();
    return;
  }

  await canal.consume(fila, (mensagem) => mostrarTweet(canal, mensagem));
  console.log(`[${argumentos.nome}] esperando tweets... (Ctrl+C pra sair)`);

  // fecho a conexao direitinho quando der Ctrl+C
  process.on("SIGINT", async () => {
    console.log(`\n[${argumentos.nome}] saindo (a assinatura continua salva no rabbit)`);
    await conexao.close();
    process.exit(0);
  });
}

main().catch((erro) => {
  console.error("erro no assinante:", erro.message ?? erro);
  process.exit(1);
});
