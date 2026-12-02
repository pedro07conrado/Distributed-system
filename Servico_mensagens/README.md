# Serviço de Mensagens — Notificação de tweets com RabbitMQ

Sistema de coleta, classificação e notificação de tweets por tópico, feito em **Java 17** com **RabbitMQ**.

**Autores:** Pedro Conrado, Ruan Azevedo, Davi Minakawa

## Arquitetura

```mermaid
flowchart LR
    J[dados/tweets.json] -->|1. coleta| C[Coletor]
    C -->|2. publica| F[(fila: tweets)]
    F -->|3. consome| K[Classificador 1..N]
    K -->|4. publica por tópico| E{{exchange: tweets.topicos}}
    E -->|futebol| A1[Assinante ana]
    E -->|volei| A1
    E -->|basquete| A2[Assinante bia]
```

| Etapa | Classe | O que faz |
|---|---|---|
| 1–2 | `Coletor` | Lê os tweets do JSON, filtra por palavra-chave, normaliza e envia para a fila `tweets` |
| 3–4 | `Classificador` | Consome a fila, identifica o tópico por palavras-chave e publica na exchange `tweets.topicos` (tipo *topic*). Tweets sem tópico são descartados |
| 5 | `Assinante` | Cria uma fila durável `assinante.<nome>` ligada aos tópicos escolhidos e recebe os tweets |

Tópicos disponíveis: `futebol`, `volei`, `basquete`.

Como a fila do assinante é durável, a assinatura fica registrada no RabbitMQ. Se o assinante fechar o programa, os tweets ficam guardados até ele voltar.

Vários classificadores podem rodar juntos. O RabbitMQ divide as mensagens entre eles (`prefetch = 1`).

## Estrutura

```
Servico_mensagens/
├── src/
│   ├── Configuracao.java        # endereço do RabbitMQ, nomes de fila/exchange, palavras-chave
│   ├── Tweet.java               # modelo do tweet (serializado em JSON)
│   ├── Coletor.java
│   ├── Classificador.java
│   ├── Assinante.java
│   └── TesteClassificador.java  # testes da classificação e do filtro
├── dados/tweets.json            # tweets de exemplo
└── lib/                         # jars das dependências
```

## Requisitos

- JDK 17
- RabbitMQ em `localhost:5672` (usuário `guest`, senha `guest`)

Para subir o RabbitMQ com Docker:

```bash
docker run -d --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:3-management
```

Painel web: http://localhost:15672

Para usar outro servidor, defina `RABBITMQ_HOST`, `RABBITMQ_PORTA`, `RABBITMQ_USUARIO` e `RABBITMQ_SENHA`.

## Como compilar

Dentro da pasta `Servico_mensagens`:

```bash
javac -encoding UTF-8 -cp "lib/*" -d out src/*.java
```

## Como executar

Cada programa em um terminal, dentro de `Servico_mensagens`.

> No Windows o classpath é `"out;lib/*"`. No Linux/Mac use `"out:lib/*"`.

**1. Assinantes** (assinam antes de começar a receber):

```bash
java -cp "out;lib/*" Assinante --nome ana futebol volei
java -cp "out;lib/*" Assinante --nome bia basquete
```

**2. Classificadores** (um ou mais):

```bash
java -cp "out;lib/*" Classificador --nome classificador-1
java -cp "out;lib/*" Classificador --nome classificador-2
```

**3. Coletor:**

```bash
java -cp "out;lib/*" Coletor
java -cp "out;lib/*" Coletor --arquivo dados/tweets.json --intervalo 1000
```

### Opções

| Programa | Opção | Descrição |
|---|---|---|
| `Coletor` | `--arquivo <caminho>` | JSON com os tweets (padrão `dados/tweets.json`) |
| `Coletor` | `--intervalo <ms>` | Espera entre cada envio (padrão `500`) |
| `Classificador` | `--nome <nome>` | Nome que aparece no log |
| `Assinante` | `--nome <nome>` | Obrigatório. Define a fila `assinante.<nome>` |
| `Assinante` | `<topicos...>` | Tópicos para assinar |
| `Assinante` | `--cancelar <topicos...>` | Deixa de assinar os tópicos |
| `Assinante` | `--apenas-assinar` | Registra a assinatura e sai |

### Testes

Não precisam do RabbitMQ:

```bash
java -cp "out;lib/*" TesteClassificador
```

## Bibliotecas

Não padrão (já incluídas em `lib/`):

| Biblioteca | Versão | Uso |
|---|---|---|
| `amqp-client` | 5.26.0 | Cliente oficial do RabbitMQ para Java: conexão, filas, exchange, publish e consume |
| `gson` | 2.10 | Leitura do arquivo de tweets e conversão do tweet para/de JSON |
| `slf4j-api` + `slf4j-simple` | 1.7.36 | Log usado internamente pelo `amqp-client` |

Padrão do Java: `java.nio.file`, `java.text.Normalizer`, `java.util`, `java.util.regex`.

## Exemplo de uso

**Terminal 1** — assinante:

```
> java -cp "out;lib/*" Assinante --nome ana futebol volei
[ana] assinou: futebol, volei (fila assinante.ana)
[ana] esperando tweets... (Ctrl+C pra sair)
```

**Terminal 2** — classificador:

```
> java -cp "out;lib/*" Classificador --nome classificador-1
[classificador-1] esperando tweets na fila 'tweets'... (Ctrl+C pra sair)
```

**Terminal 3** — coletor:

```
> java -cp "out;lib/*" Coletor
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
