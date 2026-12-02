/*
 * Descricao: configuracoes do assinante. Aq fica o endereco do RabbitMQ, o nome
 *            da exchange de topicos e os topicos q existem. O nome da exchange
 *            tem q ser igual ao do classificador java.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 */

// da pra trocar pelo ambiente se o rabbit estiver em outra maquina
const RABBITMQ_HOST = process.env.RABBITMQ_HOST || "localhost";
const RABBITMQ_PORTA = process.env.RABBITMQ_PORTA || "5672";
const RABBITMQ_USUARIO = process.env.RABBITMQ_USUARIO || "guest";
const RABBITMQ_SENHA = process.env.RABBITMQ_SENHA || "guest";

/** url de conexao no formato q o amqplib pede */
export const URL_RABBITMQ = `amqp://${encodeURIComponent(RABBITMQ_USUARIO)}:${encodeURIComponent(RABBITMQ_SENHA)}@${RABBITMQ_HOST}:${RABBITMQ_PORTA}`;

/** exchange do tipo topic onde o classificador java publica (passo 4 da figura) */
export const EXCHANGE_TOPICOS = "tweets.topicos";

/** prefixo da fila de cada assinante, ex: assinante.pedro */
export const PREFIXO_FILA_ASSINANTE = "assinante.";

/** topicos q o classificador sabe identificar */
export const TOPICOS_DISPONIVEIS = ["futebol", "volei", "basquete"];

/** formato do tweet q chega do classificador (mesmos campos da classe Tweet do java) */
export interface Tweet {
  id: string;
  usuario: string;
  texto: string;
  data: string;
  topico?: string;
  classificador?: string;
}
