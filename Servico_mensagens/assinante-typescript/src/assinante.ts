/*
   Descricao: assinante de topicos (passo 5 da figura). Cada assinante tem uma
              fila propria no RabbitMQ (assinante.<nome>) ligada aos topicos que
              ele escolheu na exchange "tweets.topicos". Essa ligacao e a
              assinatura: ela fica salva no RabbitMQ, entao quem assinou recebe
              os tweets mesmo que cheguem enquanto o programa estava fechado.
              Uso: node dist/assinante.js <nome> <topico> [outros topicos...]
              Topicos: tecnologia.ia, tecnologia.games, tecnologia.celulares
              ou tecnologia.* (curinga: recebe todos)
   Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
   Data de criacao: 02/12/2026
   Ultima atualizacao: 16/12/2026
*/

import * as amqp from "amqplib";

// endereco do RabbitMQ: "localhost" na propria maquina ou "rabbitmq" no docker compose
const RABBITMQ_HOST = process.env.RABBITMQ_HOST ?? "localhost";
const EXCHANGE_TOPICOS = "tweets.topicos";
const TOPICOS = ["tecnologia.ia", "tecnologia.games", "tecnologia.celulares", "tecnologia.*"];

/* Formato do tweet que chega do classificador (mesmos campos da classe Tweet do Java). */
interface Tweet {
    id: string;
    usuario: string;
    texto: string;
    data: string;
    topico: string;
}

class Assinante {
    private canal!: amqp.Channel;
    private nome: string;
    private topicos: string[];

    /*
       Entrada: nome = nome do assinante; topicos = topicos que ele quer receber.
    */
    constructor(nome: string, topicos: string[]) {
        this.nome = nome;
        this.topicos = topicos;
    }

    /*
       Conecta no RabbitMQ, cria a fila do assinante e liga
       ela em cada topico escolhido.
       Return: nome da fila do assinante.
    */
    async assinar(): Promise<string> {
        const conexao = await amqp.connect("amqp://" + RABBITMQ_HOST);
        this.canal = await conexao.createChannel();
        await this.canal.assertExchange(EXCHANGE_TOPICOS, "topic", { durable: true });

        const fila = "assinante." + this.nome;
        await this.canal.assertQueue(fila, { durable: true });
        for (const topico of this.topicos) {
            await this.canal.bindQueue(fila, EXCHANGE_TOPICOS, topico);
        }
        console.log(`[${this.nome}] assinou: ${this.topicos.join(", ")} (fila ${fila})`);
        return fila;
    }

    /*
       Fica esperando os tweets dos topicos assinados e mostra cada um na tela.
       Entrada: fila = nome da fila do assinante.
       return: nenhuma.
    */
    async receber(fila: string): Promise<void> {
        await this.canal.consume(fila, (mensagem) => this.mostrarTweet(mensagem));
        console.log(`[${this.nome}] esperando tweets... (Ctrl+C pra sair)`);
    }

    /*
       Mostra o tweet que chegou e confirma o recebimento pro RabbitMQ.
       Entrada: mensagem = mensagem recebida da fila.
       return: nenhuma.
    */
    private mostrarTweet(mensagem: amqp.ConsumeMessage | null): void {
        if (mensagem === null) {
            return;
        }
        const tweet: Tweet = JSON.parse(mensagem.content.toString("utf-8"));
        console.log(`[${tweet.topico}] @${tweet.usuario}: ${tweet.texto}`);

        this.canal.ack(mensagem); // Confirma o recebimento da mensagem
    }
}

/*
   Ponto de entrada: le o nome e os topicos da linha de comando, assina e
   fica recebendo.
   Entrada: argumentos da linha de comando.
   return: nenhuma.
*/
async function main(): Promise<void> {
    const [nome, ...topicos] = process.argv.slice(2); // Coleta os argumentos de entrada.

    // Valida o nome e os tópicos existentes.
    // Nome existe?
    // Topicos existem?
    // Algum tópico não está incluso na lista de tópicos?
    if (!nome || topicos.length === 0 || topicos.some((topico) => !TOPICOS.includes(topico))) {
        console.log("topicos:\n - " + TOPICOS.join("\n - ") + "\n");
        console.log("\nuso: node dist/assinante.js <nome> <topico> [outros topicos...]\n");
        return;
    }

    const assinante = new Assinante(nome, topicos);
    const fila = await assinante.assinar();
    await assinante.receber(fila);
}

main().catch((erro) => console.log("Erro no assinante: " + erro.message));
