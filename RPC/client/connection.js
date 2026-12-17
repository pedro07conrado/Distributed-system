/*
   Descricao: parte gRPC do cliente (Node.js). Le o contrato movies.proto, cria o
              stub e faz as chamadas remotas.
   Autor: Pedro Conrado
   Data de criacao: 17/12/2026
   Ultima atualizacao: 17/12/2026

   Comparando com o connection.js da RED:
     RED -> eu codifico o Protobuf, coloco os 4 bytes de tamanho e uso o socket.
     RPC -> o gRPC faz tudo isso. Aqui so sobra chamar a funcao.
*/

const path = require("node:path");                     // monta caminhos de arquivos
const grpc = require("@grpc/grpc-js");                 // gRPC: conexao e chamadas remotas
const protoLoader = require("@grpc/proto-loader");     // le o arquivo .proto

// 1) Le o contrato, o mesmo .proto que gerou o codigo do servidor.
const PROTO_PATH = path.join(__dirname, "..", "proto", "movies.proto");
const definition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,   // mantem os nomes dos campos como estao no .proto
  defaults: true,   // campo vazio vem como "" ou 0, e nao undefined
  arrays: true,     // lista vazia vem como []
});

// 2) Transforma o contrato em objetos JavaScript ("filmes" e o package do .proto).
const { filmes } = grpc.loadPackageDefinition(definition);

/*
   Cria o stub: objeto local que tem as mesmas funcoes do servidor.
   Entrada: address = "host:porta" do servidor.
   Saida: stub do MovieService. A conexao so abre na primeira chamada.
*/
function createStub(address) {
  // createInsecure = sem criptografia (TLS), suficiente pra rodar local
  return new filmes.MovieService(address, grpc.credentials.createInsecure());
}

/*
   Faz uma chamada remota e espera a resposta.
   Entrada: stub; method = nome da funcao no .proto (ex: "GetMovie");
            request = dados da mensagem (ex: { id: "..." }).
   Saida: Promise com o MovieReply. Se o servidor devolver erro, a Promise falha.
*/
function call(stub, method, request) {
  return new Promise((resolve, reject) => {
    // Parece uma funcao local, mas executa no servidor Python.
    stub[method](request, (error, reply) => {
      if (error) reject(error);   // ex: NOT_FOUND, INVALID_ARGUMENT
      else resolve(reply);        // MovieReply ja convertido em objeto
    });
  });
}

/*
   Descobre o nome do erro gRPC.
   Entrada: error = erro da chamada (error.code e um numero, ex: 5).
   Saida: nome do status (ex: "NOT_FOUND").
*/
function statusName(error) {
  return grpc.status[error.code];
}

module.exports = { createStub, call, statusName };
