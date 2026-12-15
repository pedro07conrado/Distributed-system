# Serviço de Mensagens - Notificação de tweets de tecnologia com RabbitMQ

**Autores:** Pedro Conrado, Ruan Azevedo, Davi Minakawa

Cada membro fez uma parte em uma linguagem diferente. As partes não conversam direto: tudo passa pelo RabbitMQ, numa **fila** (coletor → classificador) e num **publish-subscribe** por tópico (classificador → assinantes).

| Parte | Linguagem | Pasta | Classe |
|---|---|---|---|
| Coletor (passos 1 e 2) | Python | `coletor-python/` | `Coletor` |
| Classificador (passos 3 e 4) | Java | `classificador-java/` | `Classificador` e `Tweet` |
| Assinante (passo 5) | TypeScript | `assinante-typescript/` | `Assinante` |

```mermaid
flowchart LR
    J[tweets.json] -->|1. le| C[Coletor<br/>Python]
    C -->|2. envia| F[(fila: tweets)]
    F -->|3. consome| K[Classificador<br/>Java]
    K -->|4. publica no topico| E{{exchange topic: tweets.topicos}}
    E -->|tecnologia.ia| A1[Assinante ana<br/>TypeScript]
    E -->|tecnologia.games| A1
    E -->|tecnologia.*| A2[Assinante bia<br/>TypeScript]
```

- **Coletor:** lê `dados/tweets.json`, fica só com os tweets que têm palavras de tecnologia e manda cada um pra fila `tweets`.
- **Classificador:** pega os tweets da fila, descobre o tópico pelas palavras-chave e publica na exchange `tweets.topicos`. Tweet sem tópico é descartado.
- **Assinante:** cria a fila `assinante.<nome>` e liga ela nos tópicos escolhidos (essa é a assinatura, que fica salva no RabbitMQ). Depois mostra os tweets que chegam.

Tópicos: `tecnologia.ia`, `tecnologia.games` e `tecnologia.celulares`. Como a exchange é do tipo **topic**, o assinante pode usar o curinga `tecnologia.*` para receber os três.

## Requisitos

- Docker com Docker Compose (no Linux: pacote `docker` + `docker compose`; no Windows: Docker Desktop).

Não precisa instalar Python, Java, Node nem RabbitMQ: cada parte tem seu `Dockerfile` e o `compose.yaml` sobe tudo.

## Como compilar e executar

Na pasta `Servico_mensagens`:

```bash
docker compose up --build
```

O `--build` compila as 3 partes (dentro das imagens) e depois sobe, nessa ordem:

1. `rabbitmq` - o serviço de mensagens (painel web em http://localhost:15672, usuário e senha `guest`)
2. `assinante-ana` e `assinante-bia` - assinam os tópicos
3. `classificador` - fica esperando tweets na fila
4. `coletor` - espera 5 segundos (pros assinantes já terem assinado) e envia os tweets

Os logs de todos aparecem juntos, com o nome do serviço na frente. Pra parar: `Ctrl+C` e depois `docker compose down`.

Pra ver cada parte num terminal separado (bom pra apresentar):

```bash
docker compose up --build -d              # sobe tudo em segundo plano
docker compose logs -f assinante-ana      # terminal 1
docker compose logs -f assinante-bia      # terminal 2
docker compose logs -f classificador      # terminal 3
docker compose run --rm coletor           # terminal 4: roda o coletor de novo
docker compose down                       # desliga tudo
```

Pra ver o RabbitMQ dividindo os tweets entre dois classificadores: `docker compose up -d --scale classificador=2`.

## Bibliotecas

| Parte | Biblioteca | Pra que serve |
|---|---|---|
| Coletor | `pika` | cliente do RabbitMQ em Python (conectar, criar a fila e enviar) |
| Classificador | `amqp-client` | cliente oficial do RabbitMQ em Java (consumir a fila e publicar no tópico) |
| Classificador | `gson` | converter o tweet de/para JSON |
| Classificador | `slf4j-api` e `slf4j-simple` | log usado por dentro do `amqp-client` |
| Assinante | `amqplib` (0.10.9) | cliente do RabbitMQ em Node.js (fila, assinatura e receber) |
| Assinante | `typescript` e `@types/*` | só pra compilar o TypeScript |

Os jars do Java já estão em `classificador-java/lib/`.

Imagens Docker usadas: `rabbitmq:4-management` (o serviço de mensagens), `python:3.12-slim`, `eclipse-temurin:17-jdk` e `node:22-slim` (uma pra cada parte).

## Exemplo de uso

```
> docker compose up --build
assinante-ana-1  | [ana] assinou: tecnologia.ia, tecnologia.games (fila assinante.ana)
assinante-ana-1  | [ana] esperando tweets... (Ctrl+C pra sair)
assinante-bia-1  | [bia] assinou: tecnologia.* (fila assinante.bia)
classificador-1  | [classificador] esperando tweets na fila 'tweets'... (Ctrl+C pra sair)
coletor-1        | [coletor] enviado #1 @dev_curioso: Testei o novo modelo de linguagem e a IA já escreve código melhor que muito estagiário
classificador-1  | [classificador] #1 -> tecnologia.ia
assinante-ana-1  | [tecnologia.ia] @dev_curioso: Testei o novo modelo de linguagem e a IA já escreve código melhor que muito estagiário
assinante-bia-1  | [tecnologia.ia] @dev_curioso: Testei o novo modelo de linguagem e a IA já escreve código melhor que muito estagiário
coletor-1        | [coletor] enviado #2 @gamer_br: Zerei o novo RPG no PlayStation, melhor game do ano fácil
classificador-1  | [classificador] #2 -> tecnologia.games
assinante-ana-1  | [tecnologia.games] @gamer_br: Zerei o novo RPG no PlayStation, melhor game do ano fácil
assinante-bia-1  | [tecnologia.games] @gamer_br: Zerei o novo RPG no PlayStation, melhor game do ano fácil
coletor-1        | [coletor] ignorado #3: nao fala de tecnologia
coletor-1        | [coletor] enviado #4 @tech_review: O celular novo da Samsung tem bateria que dura dois dias e 5G mais rápido
classificador-1  | [classificador] #4 -> tecnologia.celulares
assinante-bia-1  | [tecnologia.celulares] @tech_review: O celular novo da Samsung tem bateria que dura dois dias e 5G mais rápido
...
coletor-1        | [coletor] enviado #6 @zezinho: Minha internet caiu de novo hoje, não aguento mais
classificador-1  | [classificador] #6 sem topico, descartado
...
coletor-1        | [coletor] fim: 14 tweets enviados de 16
```

- A `ana` só recebe `tecnologia.ia` e `tecnologia.games` (o tweet #4, de celulares, não chega nela).
- A `bia` assinou `tecnologia.*` e recebe os três tópicos.
- O tweet #6 passou no coletor (fala de internet), mas o classificador não achou tópico e descartou.
