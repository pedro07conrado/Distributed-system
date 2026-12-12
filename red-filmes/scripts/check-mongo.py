"""
Arquivo: check-mongo.py
Descricao: verifica o MongoDB local (127.0.0.1:27017) pros scripts .ps1, sem
           escrever nada no stderr (o PowerShell 5.1 trata stderr como erro).
           Uso:
             python scripts/check-mongo.py ping   -> sai 0 se o banco responde, 1 se nao
             python scripts/check-mongo.py count  -> mostra quantos filmes tem em
                                                     sample_mflix.movies; sai 0 se
                                                     tiver filmes, 2 se estiver
                                                     vazia, 1 se o banco nao responde
Autor: Pedro Conrado Negreiro
Data de criacao: 19/11/2026
Atualizacoes: 27/11/2026
"""

import sys

from pymongo import MongoClient


def main():
    """
    Faz o ping no banco e, no modo "count", conta os filmes.

    Parametros:
        nenhum (usa sys.argv[1]: "ping" ou "count").
    Retorno:
        None. O resultado vai no codigo de saida (0, 1 ou 2).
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
