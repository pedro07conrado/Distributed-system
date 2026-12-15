"""
   Descricao: confere o MongoDB local (127.0.0.1:27017) pros scripts .ps1, sem
              escrever nada no stderr (o PowerShell 5.1 trata stderr como erro).
              Uso: python scripts/check-mongo.py ping   (sai 0 se o banco responde, 1 se nao)
                   python scripts/check-mongo.py count  (mostra quantos filmes tem;
                   sai 0 se tiver filmes, 2 se estiver vazia, 1 se o banco nao responde)
   Autor: Pedro Conrado
   Data de criacao: 06/11/2026
   Ultima atualizacao: 08/11/2026
"""

import sys

from pymongo import MongoClient


def main():
    """
    Faz o ping no banco e, no modo "count", conta os filmes.
    Entrada: sys.argv[1] = "ping" ou "count".
    Saida: o resultado vai no codigo de saida (0, 1 ou 2).
    """
    mode = sys.argv[1] if len(sys.argv) > 1 else "ping"
    try:
        with MongoClient("mongodb://127.0.0.1:27017", serverSelectionTimeoutMS=1000) as client:
            client.admin.command("ping")
            if mode == "count":
                total = client.sample_mflix.movies.estimated_document_count()
                print(f"Filmes na colecao sample_mflix.movies: {total}")
                sys.exit(0 if total else 2)
    except Exception:
        sys.exit(1)


if __name__ == "__main__":
    main()
