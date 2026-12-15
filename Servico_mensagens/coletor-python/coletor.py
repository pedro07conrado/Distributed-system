"""
   Descricao: coletor de tweets (passos 1 e 2 da figura). Le os tweets do
              arquivo dados/tweets.json, fica so com os que falam de tecnologia
              (palavras-chave) e manda cada um pra fila "tweets" do RabbitMQ.
              Quem le essa fila e o classificador em Java.
              Uso: python coletor.py
   Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
   Data de criacao: 02/12/2026
   Ultima atualizacao: 02/12/2026
"""

import json
import os
import time
import unicodedata

import pika

# endereco do RabbitMQ: "localhost" na propria maquina ou "rabbitmq" no docker compose
RABBITMQ_HOST = os.getenv("RABBITMQ_HOST", "localhost")
FILA_TWEETS = "tweets"
ARQUIVO_TWEETS = "dados/tweets.json"

# palavras que descrevem os topicos de interesse (ia, games e celulares) e
# umas gerais de tecnologia. Tweet com palavra geral passa aqui, mas o
# classificador nao acha topico e descarta (passo 4 da figura).
PALAVRAS_CHAVE = [
    "inteligencia artificial", "modelo de linguagem", "chatgpt", "machine learning", "rede neural",
    "game", "console", "playstation", "xbox", "nintendo", "steam", "jogo",
    "celular", "smartphone", "iphone", "android", "bateria",
    "tecnologia", "internet", "notebook", "aplicativo", "software",
]


class Coletor:
    """Le os tweets do arquivo e manda os de interesse pra fila."""

    def __init__(self):
        """
        Conecta no RabbitMQ e cria a fila "tweets" se ela
        ainda nao existir.
        Entrada: nenhuma.
        Saida: nenhuma.
        """
        self.conexao = pika.BlockingConnection(pika.ConnectionParameters(RABBITMQ_HOST))
        self.canal = self.conexao.channel()
        self.canal.queue_declare(queue=FILA_TWEETS, durable=True)

    def normalizar(self, texto):
        """
        Deixa o texto minusculo, sem acento e sem pontuacao, pra comparar com
        as palavras-chave (pre-processamento).
        Entrada: texto = texto original do tweet.
        Saida: texto normalizado, com um espaco no comeco e no fim.
        """
        sem_acento = unicodedata.normalize("NFD", texto.lower())
        sem_acento = "".join(letra for letra in sem_acento if not unicodedata.combining(letra))
        so_letras = "".join(letra if letra.isalnum() else " " for letra in sem_acento)
        return " " + " ".join(so_letras.split()) + " "

    def tem_palavra_chave(self, texto):
        """
        Confere se o tweet tem alguma das palavras-chave (palavra inteira).
        Entrada: texto = texto do tweet.
        Saida: True se achou alguma palavra, False se nao.
        """
        texto_normalizado = self.normalizar(texto)
        for palavra in PALAVRAS_CHAVE:
            if " " + palavra + " " in texto_normalizado:
                return True
        return False

    def enviar(self, tweet):
        """
        Manda o tweet pra fila "tweets" em formato JSON.
        Entrada: tweet = dicionario com id, usuario, texto e data.
        Saida: nenhuma.
        """
        corpo = json.dumps(tweet, ensure_ascii=False)
        self.canal.basic_publish(exchange="", routing_key=FILA_TWEETS, body=corpo.encode("utf-8"))

    def coletar(self):
        """
        Le o arquivo de tweets e manda pra fila so os que tem palavra-chave.
        Entrada: nenhuma.
        Saida: nenhuma (mostra no terminal o que foi enviado e o que foi ignorado).
        """
        with open(ARQUIVO_TWEETS, encoding="utf-8") as arquivo:
            tweets = json.load(arquivo)

        enviados = 0
        for tweet in tweets:
            if self.tem_palavra_chave(tweet["texto"]):
                self.enviar(tweet)
                enviados += 1
                print(f"[coletor] enviado #{tweet['id']} @{tweet['usuario']}: {tweet['texto']}")
                time.sleep(0.5)  # espera um pouco pra dar pra ver chegando aos poucos
            else:
                print(f"[coletor] ignorado #{tweet['id']}: nao fala de tecnologia")
        print(f"[coletor] fim: {enviados} tweets enviados de {len(tweets)}")

    def fechar(self):
        """
        Fecha a conexao com o RabbitMQ.
        Entrada: nenhuma.
        Saida: nenhuma.
        """
        self.conexao.close()


if __name__ == "__main__":
    coletor = Coletor()
    coletor.coletar()
    coletor.fechar()
