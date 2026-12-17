"""
Arquivo: server.py
Descricao: servidor TCP do gerenciamento de filmes (Python). Conecta no MongoDB
           (colecao sample_mflix.movies), atende varios clientes ao mesmo tempo
           (uma thread por cliente), recebe cada Request em Protobuf, executa a
           operacao e devolve um Response em Protobuf. Qualquer erro (codigo
           inexistente, campo vazio, banco fora do ar...) volta pro cliente no
           Response, com o status e a mensagem.
Autor: Pedro Conrado Negreiro
Data de criacao: 19/11/2026
Atualizacoes: 27/11/2026
"""

import argparse
import logging
import os
import socketserver

from google.protobuf.message import DecodeError
from pymongo import MongoClient
from pymongo.errors import PyMongoError

import movies_pb2 as pb
from protocol import ProtocolError, receive_message, send_message
from service import MovieService, ServiceError


def execute(service, request):
    """
    Chama o metodo do servico que corresponde a operacao do Request.

    Parametros:
        service: MovieService com acesso ao banco.
        request: Request (Protobuf) recebido.
    Retorno:
        Response (Protobuf) da operacao.
    Erros:
        ServiceError INVALID_ARGUMENT se a operacao nao existir.
    """
    operation = request.operation
    if operation == pb.CREATE:
        return service.create(request.movie)
    if operation == pb.READ:
        return service.read(request.id)
    if operation == pb.UPDATE:
        return service.update(request.id, request.movie)
    if operation == pb.DELETE:
        return service.delete(request.id)
    if operation == pb.LIST_BY_ACTOR:
        return service.list_by_actor(request.filter)
    if operation == pb.LIST_BY_GENRE:
        return service.list_by_genre(request.filter)
    raise ServiceError(pb.INVALID_ARGUMENT, "Operacao invalida.")


def answer(service, data, client):
    """
    Decodifica o Request, executa e transforma qualquer erro em Response.

    Parametros:
        service: MovieService com acesso ao banco.
        data: bytes do Request recebido.
        client: "ip:porta" do cliente (so pro log).
    Retorno:
        Response (Protobuf) pra enviar ao cliente.
    """
    try:
        request = pb.Request.FromString(data)
        logging.info("%s pediu %s", client, pb.Operation.Name(request.operation))
        return execute(service, request)
    except DecodeError:
        return pb.Response(status=pb.INVALID_ARGUMENT, message="Mensagem Protobuf invalida.")
    except ServiceError as error:
        return pb.Response(status=error.status, message=str(error))
    except PyMongoError:
        logging.exception("Falha ao acessar o MongoDB.")
        return pb.Response(status=pb.INTERNAL_ERROR, message="Erro ao acessar o banco de dados.")
    except Exception:
        logging.exception("Erro inesperado.")
        return pb.Response(status=pb.INTERNAL_ERROR, message="Erro interno no servidor.")


class ClientHandler(socketserver.BaseRequestHandler):
    """Atende um cliente: varios pedidos seguidos na mesma conexao."""

    def handle(self):
        """
        Laco do cliente: recebe um Request, responde, e repete ate o cliente
        fechar a conexao. Mensagem com tamanho invalido encerra a conexao.

        Parametros:
            nenhum (o socket do cliente esta em self.request).
        Retorno:
            None.
        """
        client = f"{self.client_address[0]}:{self.client_address[1]}"
        logging.info("Cliente conectado: %s", client)
        try:
            while True:
                data = receive_message(self.request) # socket conectado àquele cliente específico
                if data is None:
                    break
                send_message(self.request, answer(self.server.service, data, client))
        except (ProtocolError, OSError) as error:
            logging.warning("Conexao com %s encerrada: %s", client, error)
        logging.info("Cliente desconectado: %s", client)


class MovieServer(socketserver.ThreadingTCPServer):
    """Servidor TCP com uma thread por cliente."""
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, address, service):
        """
        Parametros:
            address: tupla (host, porta) onde o servidor vai escutar.
            service: MovieService compartilhado por todos os clientes.
        """
        self.service = service
        super().__init__(address, ClientHandler)


def main():
    """
    Ponto de entrada: le --host e --port, conecta no MongoDB e sobe o servidor.
    O banco pode ser trocado pelas variaveis MONGODB_URI e MONGODB_DATABASE.

    Parametros:
        nenhum (usa os argumentos da linha de comando).
    Retorno:
        None. Sai com codigo 1 se nao conseguir falar com o banco ou abrir a porta.
    """
    parser = argparse.ArgumentParser(description="Servidor de filmes via TCP + Protocol Buffers")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=9004)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")

    mongo = MongoClient(os.environ.get("MONGODB_URI", "mongodb://127.0.0.1:27017"), serverSelectionTimeoutMS=5000)
    try:
        mongo.admin.command("ping")
        collection = mongo[os.environ.get("MONGODB_DATABASE", "sample_mflix")].movies
        # cria uma instancia do serviço e passa para ela a referencia da colecao do MongoDB
        with MovieServer((args.host, args.port), MovieService(collection)) as server:
            print(f"Servidor ouvindo em {args.host}:{args.port}", flush=True)
            print(f"Colecao movies com {collection.estimated_document_count()} filmes", flush=True)
            server.serve_forever()
    except PyMongoError:
        print("Nao foi possivel conectar ao MongoDB. Rode antes: .\\scripts\\start-mongo.ps1")
        raise SystemExit(1)
    except OSError:
        print(f"Nao foi possivel abrir a porta {args.port}. Veja se o servidor ja esta rodando.")
        raise SystemExit(1)
    except KeyboardInterrupt:
        print("\nServidor encerrado.")
    finally:
        mongo.close()


if __name__ == "__main__":
    main()
