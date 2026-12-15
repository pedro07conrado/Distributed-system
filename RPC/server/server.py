"""
   Descricao: servidor gRPC (Python) do gerenciamento de filmes. Conecta no
              MongoDB, registra o MovieService (service.py) e fica esperando
              as chamadas remotas do cliente Java.
              Uso: python server/server.py [--host IP] [--port PORTA]
   Autor: Pedro Conrado
   Data de criacao: 06/11/2026
   Ultima atualizacao: 08/11/2026
"""

import argparse
from concurrent import futures
import os

import grpc
from pymongo import MongoClient
from pymongo.errors import PyMongoError

import movies_pb2_grpc as rpc
from service import MovieService


def main():
    """
    Conecta no MongoDB e sobe o servidor gRPC ate apertar Ctrl+C.
    Entrada: argumentos --host (padrao 127.0.0.1) e --port (padrao 50051).
             Variaveis MONGODB_URI e MONGODB_DATABASE sao opcionais.
    Saida: nenhuma.
    """
    parser = argparse.ArgumentParser(description="Servidor gRPC de filmes")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=50051)
    args = parser.parse_args()

    mongo = MongoClient(os.environ.get("MONGODB_URI", "mongodb://127.0.0.1:27017"), serverSelectionTimeoutMS=3000)
    collection = mongo[os.environ.get("MONGODB_DATABASE", "sample_mflix")].movies
    try:
        total = collection.estimated_document_count()
    except PyMongoError:
        print("Nao foi possivel conectar ao MongoDB. Rode antes: .\\scripts\\start-mongo.ps1")
        return

    # Cada chamada e atendida por uma thread (ate 10 ao mesmo tempo).
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=10))
    rpc.add_MovieServiceServicer_to_server(MovieService(collection), server)
    server.add_insecure_port(f"{args.host}:{args.port}")
    server.start()
    print(f"Servidor gRPC ouvindo em {args.host}:{args.port}", flush=True)
    print(f"Colecao movies com {total} filmes", flush=True)
    try:
        server.wait_for_termination()
    except KeyboardInterrupt:
        server.stop(0)
        print("Servidor encerrado.")


if __name__ == "__main__":
    main()
