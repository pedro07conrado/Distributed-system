/*
 * Arquivo: connection.js
 * Descricao: comunicacao TCP do cliente (Node.js). Carrega o contrato
 *            proto/movies.proto, codifica o Request em Protobuf, envia com o
 *            prefixo de 4 bytes de tamanho e le o Response da mesma forma.
 * Autor: Pedro Conrado Negreiro
 * Data de criacao: 19/11/2026
 * Atualizacoes: 27/11/2026
 */

const net = require("node:net"); // Comunicação através de sockets TCP.
const path = require("node:path"); // Manipulação de caminhos de arquivos.
const protobuf = require("protobufjs"); // Trabalhar com Protocol Buffers no JavaScript.

// Tipos carregados do mesmo .proto que o servidor usa.
const root = protobuf.loadSync(path.join(__dirname, "..", "proto", "movies.proto"));
const Request = root.lookupType("red.Request");
const Response = root.lookupType("red.Response");
const Operation = root.lookupEnum("red.Operation").values;

/**
 * Connection: uma conexao TCP com o servidor. Envia um Request e espera o
 * Response dele (um pedido por vez).
 */
class Connection {
  /**
   * @param {net.Socket} socket socket TCP ja conectado
   */
  constructor(socket) {
    this.socket = socket;
    this.buffer = Buffer.alloc(0);   // bytes recebidos que ainda nao foram lidos
    this.waiting = null;             // leitura esperando bytes chegarem
    this.closedError = null;         // erro guardado quando a conexao cai
    socket.on("data", (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.deliver();
    });
    socket.on("close", () => this.fail(new Error("Conexao encerrada pelo servidor.")));
    socket.on("error", (error) => this.fail(error));
  }

  /**
   * Abre a conexao com o servidor.
   *
   * @param {string} host endereco do servidor
   * @param {number} port porta TCP do servidor
   * @returns {Promise<Connection>} conexao pronta; rejeita se o servidor nao responder
   */
  static open(host, port) {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      //e a conexão for bem-sucedida
      socket.once("connect", () => resolve(new Connection(socket)));
      socket.once("error", () => reject(new Error(`Nao foi possivel conectar em ${host}:${port}. O servidor esta rodando?`)));
    });
  }

  /**
   * Envia um Request e espera o Response.
   *
   * @param {object} requestData campos do Request (operation, id, movie, filter)
   * @returns {Promise<object>} Response decodificado, com status em texto (ex: "OK", "NOT_FOUND")
   */
  async send(requestData) {
    // cria um msg protobuf a partir do objeto, encode codifica a msg na representacao binaria do protobug e finish finaliza a codificacao e retorna os bytes.
    const body = Request.encode(Request.create(requestData)).finish();
    const header = Buffer.alloc(4);
    header.writeUInt32BE(body.length);
    this.socket.write(Buffer.concat([header, body]));

    const size = (await this.read(4)).readUInt32BE();
    const responseBody = await this.read(size);
    // desserialização - unmarshalling. 
    return Response.toObject(Response.decode(responseBody), { enums: String, arrays: true, defaults: true });
  }

  /**
   * Le exatamente "size" bytes, esperando chegar se ainda nao tiver tudo.
   * informa quantos bytes precisamos 
   * @param {number} size quantidade de bytes
   * @returns {Promise<Buffer>} bytes lidos; rejeita se a conexao cair
   */
  read(size) {
    if (this.closedError) return Promise.reject(this.closedError);
    return new Promise((resolve, reject) => {
      this.waiting = { size, resolve, reject };
      this.deliver();
    });
  }

  /**
   * Se tem uma leitura esperando e o buffer ja tem bytes suficientes, entrega.
   *
   * @returns {void}
   */
  deliver() {
    if (this.waiting && this.buffer.length >= this.waiting.size) {
      const { size, resolve } = this.waiting;
      this.waiting = null;
      const result = this.buffer.subarray(0, size);
      this.buffer = this.buffer.subarray(size);
      resolve(result);
    }
  }

  /**
   * Guarda o erro da conexao e rejeita a leitura que estava esperando.
   *
   * @param {Error} error motivo da falha
   * @returns {void}
   */
  fail(error) {
    if (!this.closedError) this.closedError = error;
    if (this.waiting) {
      this.waiting.reject(this.closedError);
      this.waiting = null;
    }
  }

  /**
   * Fecha a conexao com o servidor.
   *
   * @returns {void}
   */
  close() {
    this.socket.end();
  }
}

module.exports = { Connection, Operation, Request, Response };
