"""
Arquivo: stop-mongo.py
Descricao: desliga o MongoDB local (comando shutdown) sem apagar os dados.
Autor: Pedro Conrado Negreiro
Data de criacao: 19/11/2026
Atualizacoes: 27/11/2026
"""

from pymongo import MongoClient
from pymongo.errors import AutoReconnect

with MongoClient("mongodb://127.0.0.1:27017", serverSelectionTimeoutMS=3000) as client:
    try:
        client.admin.command({"shutdown": 1})
    except AutoReconnect:
        # O MongoDB fecha a conexao ao terminar o processo.
        pass
print("MongoDB local encerrado.")
