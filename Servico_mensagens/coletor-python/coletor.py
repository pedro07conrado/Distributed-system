"""
Descricao: coletor de tweets em Python (passos 1 e 2 da figura).
           Le os tweets de um arquivo json, filtra pelas palavras-chave dos
           topicos de interesse, normaliza e manda pra fila "tweets" no RabbitMQ.
           Quem consome essa fila e o classificador em Java.
Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
Data de criacao: 02/12/2026
Atualizacoes:
    02/12/2026 - versao inicial
"""

import argparse
import json
import os
import re
import time
import unicodedata

import pika

# da pra trocar pelo ambiente se o rabbit estiver em outra maquina
RABBITMQ_HOST = os.getenv("RABBITMQ_HOST", "localhost")
RABBITMQ_PORTA = int(os.getenv("RABBITMQ_PORTA", "5672"))
RABBITMQ_USUARIO = os.getenv("RABBITMQ_USUARIO", "guest")
RABBITMQ_SENHA = os.getenv("RABBITMQ_SENHA", "guest")

# tem q ser o mesmo nome q o classificador java usa
FILA_TWEETS = "tweets"

ARQUIVO_PADRAO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dados", "tweets.json")

# palavras q descrevem os topicos de interesse (futebol, volei, basquete)
# mais umas gerais de esporte. assim alguns tweets passam aq mas o
# classificador nao acha topico e descarta (passo 4 fala disso)
PALAVRAS_COLETA = [
    # futebol
    "futebol", "gol", "golaco", "brasileirao", "libertadores", "goleiro", "penalti",
    "flamengo", "palmeiras", "corinthians", "zagueiro", "escanteio",
    # volei
    "volei", "voleibol", "saque", "bloqueio", "levantadora", "libero", "superliga", "cortada",
    # basquete
    "basquete", "nba", "nbb", "enterrada", "rebote", "arremesso", "lance livre",
    # gerais
    "jogo", "partida", "campeonato", "placar", "torcida", "rodada", "final", "esporte",
]


def normalizar_texto(texto):
    """
    Deixa o texto minusculo, sem acento e sem espaco sobrando.
    Uso so pra comparar com as palavras-chave, o texto q vai pra fila e o original.

    Parametros:
        texto (str): texto original do tweet

    Retorno:
        str: texto normalizado
    """
    sem_acento = unicodedata.normalize("NFKD", texto)
    sem_acento = "".join(letra for letra in sem_acento if not unicodedata.combining(letra))
    return " ".join(sem_acento.lower().split())


def carregar_tweets(caminho_arquivo):
    """
    Le o arquivo json e devolve a lista de tweets.
    Aceito tanto uma lista direto quanto {"tweets": [...]}.

    Parametros:
        caminho_arquivo (str): caminho do json

    Retorno:
        list[dict]: tweets do jeito q vieram no arquivo
    """
    with open(caminho_arquivo, encoding="utf-8") as arquivo:
        conteudo = json.load(arquivo)
    if isinstance(conteudo, dict):
        return conteudo.get("tweets", [])
    return conteudo


def tweet_interessa(texto_normalizado):
    """
    Ve se o tweet tem pelo menos uma das palavras da coleta.
    Uso \\b pra nao pegar pedaco de palavra (tipo "gol" dentro de "golfe").

    Parametros:
        texto_normalizado (str): texto ja minusculo e sem acento

    Retorno:
        bool: True se achou alguma palavra
    """
    for palavra in PALAVRAS_COLETA:
        if re.search(r"\b" + re.escape(palavra) + r"\b", texto_normalizado):
            return True
    return False


def preprocessar_tweet(tweet_original):
    """
    Reduz o tweet so pro q a gente usa (id, usuario, texto e data).
    Tb aceita o formato da api do twitter (text / full_text / user.screen_name).
    Os nomes dos campos sao os mesmos da classe Tweet do classificador java.

    Parametros:
        tweet_original (dict): tweet como veio do arquivo

    Retorno:
        dict | None: tweet reduzido, ou None se nao tiver texto
    """
    texto = tweet_original.get("texto") or tweet_original.get("full_text") or tweet_original.get("text")
    if not texto:
        return None

    usuario = tweet_original.get("usuario")
    if usuario is None and isinstance(tweet_original.get("user"), dict):
        usuario = tweet_original["user"].get("screen_name")

    return {
        "id": str(tweet_original.get("id", "")),
        "usuario": usuario or "desconhecido",
        "texto": " ".join(texto.split()),
        "data": tweet_original.get("data") or tweet_original.get("created_at", ""),
    }


def abrir_conexao():
    """
    Abre a conexao com o RabbitMQ usando as configs la de cima.

    Parametros:
        nenhum

    Retorno:
        pika.BlockingConnection: conexao aberta (quem chama fecha depois)
    """
    credenciais = pika.PlainCredentials(RABBITMQ_USUARIO, RABBITMQ_SENHA)
    return pika.BlockingConnection(pika.ConnectionParameters(
        host=RABBITMQ_HOST, port=RABBITMQ_PORTA, credentials=credenciais))


def enviar_tweet(canal, tweet):
    """
    Publica o tweet na fila "tweets". Mando como persistente
    pra nao perder se o rabbit reiniciar.

    Parametros:
        canal (pika.channel.Channel): canal aberto
        tweet (dict): tweet ja preprocessado

    Retorno:
        nenhum
    """
    canal.basic_publish(
        exchange="",
        routing_key=FILA_TWEETS,
        body=json.dumps(tweet, ensure_ascii=False).encode("utf-8"),
        properties=pika.BasicProperties(
            content_type="application/json",
            delivery_mode=pika.DeliveryMode.Persistent,
        ),
    )


def executar_coleta(caminho_arquivo, intervalo_segundos):
    """
    Faz a coleta toda: le o arquivo, filtra e manda um por um pra fila.

    Parametros:
        caminho_arquivo (str): json com os tweets
        intervalo_segundos (float): espera entre um envio e outro (simula chegada aos poucos)

    Retorno:
        tuple[int, int]: (quantos foram enviados, quantos foram ignorados)
    """
    tweets = carregar_tweets(caminho_arquivo)

    conexao = abrir_conexao()
    canal = conexao.channel()
    # mesma declaracao do classificador java (fila duravel), tanto faz quem sobe primeiro
    canal.queue_declare(queue=FILA_TWEETS, durable=True)

    total_enviados = 0
    total_ignorados = 0
    try:
        for tweet_original in tweets:
            tweet = preprocessar_tweet(tweet_original)
            if tweet is None or not tweet_interessa(normalizar_texto(tweet["texto"])):
                total_ignorados += 1
                continue

            enviar_tweet(canal, tweet)
            total_enviados += 1
            print(f"[coletor] enviado #{tweet['id']} @{tweet['usuario']}: {tweet['texto']}")
            if intervalo_segundos > 0:
                time.sleep(intervalo_segundos)
    finally:
        conexao.close()

    return total_enviados, total_ignorados


def main():
    """
    Le os argumentos da linha de comando e roda a coleta.

    Parametros:
        nenhum (vem do argv)

    Retorno:
        nenhum
    """
    leitor_args = argparse.ArgumentParser(description="Coletor de tweets -> fila do RabbitMQ")
    leitor_args.add_argument("--arquivo", default=ARQUIVO_PADRAO, help="json com os tweets")
    leitor_args.add_argument("--intervalo", type=float, default=0.5, help="segundos entre cada envio")
    argumentos = leitor_args.parse_args()

    enviados, ignorados = executar_coleta(argumentos.arquivo, argumentos.intervalo)
    print(f"[coletor] fim. enviados={enviados} ignorados={ignorados}")


if __name__ == "__main__":
    main()
