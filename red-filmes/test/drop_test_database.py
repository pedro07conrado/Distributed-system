"""
Arquivo: drop_test_database.py
Descricao: apaga a base temporaria criada pelo teste de integracao. So aceita
           nomes no formato red_filmes_test_<hex>, entao nunca apaga a sample_mflix.
           Uso: python test/drop_test_database.py <nome_da_base>
Autor: Pedro Conrado Negreiro
Data de criacao: 19/11/2026
Atualizacoes: 27/11/2026
"""

import os
import re
import sys

from pymongo import MongoClient


def main():
    """
    Le o nome da base nos argumentos, confere o formato e apaga a base.

    Parametros:
        nenhum (usa sys.argv[1]).
    Retorno:
        None. Sai com erro se o nome nao for de uma base de teste.
    """
    name = sys.argv[1]
    if not re.fullmatch(r"red_filmes_test_[a-f0-9]+", name):
        raise SystemExit("Nome de base de teste invalido.")
    with MongoClient(os.environ.get("MONGODB_URI", "mongodb://127.0.0.1:27017"), serverSelectionTimeoutMS=5000) as client:
        client.drop_database(name)


if __name__ == "__main__":
    main()
