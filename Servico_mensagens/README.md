# Serviço de Mensagens
# Notificação de tweets com RabbitMQ

Sistema de coleta, classificação e notificação de tweets por tópico usando **RabbitMQ**. Cada componente foi feito em uma linguagem diferente e eles se comunicam só pelo broker, trocando JSON.

**Autores:** Pedro Conrado, Ruan Azevedo, Davi Minakawa

| Componente | Linguagem | Pasta |
|---|---|---|
| Coletor | Python 3 | [`coletor-python/`](coletor-python/) |
| Classificador | Java 17 | [`classificador-java/`](classificador-java/) |
| Assinante | TypeScript (Node.js) | [`assinante-typescript/`](assinante-typescript/) |

## Arquitetura

```mermaid
flowchart LR
    J[tweets.json] -->|1. coleta| C[Coletor<br/>Python]
    C -->|2. publica| F[(fila: tweets)]
    F -->|3. consome| K[Classificador 1..N<br/>Java]
    K -->|4. publica por tópico| E{{exchange: tweets.topicos}}
    E -->|futebol| A1[Assinante ana<br/>TypeScript]
    E -->|volei| A1
    E -->|basquete| A2[Assinante bia<br/>TypeScript]
```

| Etapa | Componente | O que faz |
|---|---|---|
| 1–2 | Coletor | Lê os tweets do JSON, filtra por palavra-chave, normaliza e envia para a fila `tweets` |
| 3–4 | Classificador | Consome a fila, identifica o tópico por palavras-chave e publica na exchange `tweets.topicos` (tipo *topic*, routing key = tópico). Tweets sem tópico são descartados |
| 5 | Assinante | Cria uma fila durável `assinante.<nome>` ligada aos tópicos escolhidos e recebe os tweets |

Tópicos disponíveis: `futebol`, `volei`, `basquete`.

- Como a fila do assinante é durável, a assinatura fica registrada no RabbitMQ. Se o assinante fechar o programa, os tweets ficam guardados até ele voltar.
- Vários classificadores podem rodar juntos. O RabbitMQ divide as mensagens entre eles (`prefetch = 1`).

### Formato da mensagem

O tweet trafega como JSON com os mesmos campos nas três linguagens:

```json
{ "id": "1", "usuario": "torcedor_rubro", "texto": "Que golaço do Flamengo!", "data": "2026-11-30T21:10:00" }
```

O classificador acrescenta `topico` e `classificador` antes de publicar na exchange.

## Estrutura

```
Servico_mensagens/
├── coletor-python/
│   ├── coletor.py              # coleta, filtra e envia para a fila
│   ├── test_coletor.py         # testes do filtro e do pré-processamento
│   ├── requirements.txt
│   └── dados/tweets.json       # tweets de exemplo
├── classificador-java/
│   ├── src/
│   │   ├── Classificador.java
│   │   ├── Configuracao.java   # endereço do RabbitMQ, fila/exchange, palavras-chave
│   │   ├── Tweet.java          # modelo do tweet (JSON)
│   │   └── TesteClassificador.java
│   └── lib/                    # jars das dependências
└── assinante-typescript/
    ├── src/
    │   ├── assinante.ts
    │   └── config.ts           # endereço do RabbitMQ, exchange, tópicos
    ├── package.json
    └── tsconfig.json
```

## Requisitos

- Python 3.10+
- JDK 17
- Node.js 18+
- RabbitMQ em `localhost:5672` (usuário `guest`, senha `guest`)

Para subir o RabbitMQ com Docker:

```bash
docker run -d --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:3-management
```

Painel web: http://localhost:15672

Para usar outro servidor, defina `RABBITMQ_HOST`, `RABBITMQ_PORTA`, `RABBITMQ_USUARIO` e `RABBITMQ_SENHA` (vale para os três componentes).

## Como compilar

**Coletor (Python)** — não compila, só instala a dependência:

```bash
cd coletor-python
python -m venv .venv
.venv\Scripts\activate          # Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
```

**Classificador (Java):**

```bash
cd classificador-java
javac -encoding UTF-8 -cp "lib/*" -d out src/*.java
```

**Assinante (TypeScript):**

```bash
cd assinante-typescript
npm install
npm run build
```

## Como executar

Cada programa em um terminal, dentro da pasta do componente.

> No Windows o classpath do Java é `"out;lib/*"`. No Linux/Mac use `"out:lib/*"`.

**1. Assinantes** (assinam antes de começar a receber) — em `assinante-typescript/`:

```bash
node dist/assinante.js --nome ana futebol volei
node dist/assinante.js --nome bia basquete
```

**2. Classificadores** (um ou mais) — em `classificador-java/`:

```bash
java -cp "out;lib/*" Classificador --nome classificador-1
java -cp "out;lib/*" Classificador --nome classificador-2
```

**3. Coletor** — em `coletor-python/`:

```bash
python coletor.py
python coletor.py --arquivo dados/tweets.json --intervalo 1
```

### Opções

| Programa | Opção | Descrição |
|---|---|---|
| Coletor | `--arquivo <caminho>` | JSON com os tweets (padrão `dados/tweets.json`) |
| Coletor | `--intervalo <segundos>` | Espera entre cada envio (padrão `0.5`) |
| Classificador | `--nome <nome>` | Nome que aparece no log |
| Assinante | `--nome <nome>` | Obrigatório. Define a fila `assinante.<nome>` |
| Assinante | `<topicos...>` | Tópicos para assinar |
| Assinante | `--cancelar <topicos...>` | Deixa de assinar os tópicos |
| Assinante | `--apenas-assinar` | Registra a assinatura e sai |

### Testes

Não precisam do RabbitMQ:

```bash
cd coletor-python && python -m unittest -v test_coletor
cd classificador-java && java -cp "out;lib/*" TesteClassificador
```

## Bibliotecas

Não padrão:

| Componente | Biblioteca | Versão | Uso |
|---|---|---|---|
| Coletor | `pika` | 1.3.2 | Cliente AMQP do RabbitMQ para Python: conexão, fila e publish |
| Classificador | `amqp-client` | 5.26.0 | Cliente oficial do RabbitMQ para Java: consume, exchange e publish |
| Classificador | `gson` | 2.10 | Conversão do tweet para/de JSON |
| Classificador | `slf4j-api` + `slf4j-simple` | 1.7.36 | Log usado internamente pelo `amqp-client` |
| Assinante | `amqplib` | 0.10.4 | Cliente AMQP do RabbitMQ para Node.js: fila, bind e consume |
| Assinante | `typescript` + `@types/*` | 5.6.3 | Compilador TypeScript e tipos (só para compilar) |

Os jars do classificador já estão em `classificador-java/lib/`.

Padrão: Python (`json`, `argparse`, `re`, `unicodedata`, `unittest`), Java (`java.text.Normalizer`, `java.util`, `java.util.regex`).

## Exemplo de uso

**Terminal 1** — assinante (TypeScript):

```
> node dist/assinante.js --nome ana futebol volei
[ana] assinou: futebol, volei (fila assinante.ana)
[ana] esperando tweets... (Ctrl+C pra sair)
```

**Terminal 2** — classificador (Java):

```
> java -cp "out;lib/*" Classificador --nome classificador-1
[classificador-1] esperando tweets na fila 'tweets'... (Ctrl+C pra sair)
```

**Terminal 3** — coletor (Python):

```
> python coletor.py
[coletor] enviado #1 @torcedor_rubro: Que golaço do Flamengo no fim do jogo! Brasileirão pegando fogo
[coletor] enviado #2 @voleibr: Seleção feminina de vôlei vence o tie-break com bloqueio decisivo da central
...
[coletor] fim. enviados=13 ignorados=3
```

No terminal 2:

```
[classificador-1] #1 -> futebol
[classificador-1] #2 -> volei
[classificador-1] #4 -> basquete
[classificador-1] sem topico, descartado #6: Que jogo chato hoje, nem vale a pena comentar
```

No terminal 1 (a `ana` só recebe futebol e vôlei):

```
[futebol] @torcedor_rubro: Que golaço do Flamengo no fim do jogo! Brasileirão pegando fogo
[volei] @voleibr: Seleção feminina de vôlei vence o tie-break com bloqueio decisivo da central
```
