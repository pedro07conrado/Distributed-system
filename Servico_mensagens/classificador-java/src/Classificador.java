/*
   Descricao: classificador de tweets (passos 3 e 4 da figura). Pega os tweets
              da fila "tweets", descobre o topico pelas palavras-chave e publica
              o tweet na exchange "tweets.topicos" (tipo topic) com o topico
              como routing key. Tweet sem topico e descartado.
              Da pra abrir mais de um classificador; o RabbitMQ divide os
              tweets entre eles.
              Uso: java -cp "out:lib/*" Classificador [nome]
   Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
   Data de criacao: 02/12/2026
   Ultima atualizacao: 02/12/2026
*/

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.DeliverCallback;

import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class Classificador {

    // endereco do RabbitMQ: "localhost" na propria maquina ou "rabbitmq" no docker compose
    private static final String RABBITMQ_HOST = System.getenv().getOrDefault("RABBITMQ_HOST", "localhost");
    private static final String FILA_TWEETS = "tweets";
    private static final String EXCHANGE_TOPICOS = "tweets.topicos";

    private final String nome;
    private final Map<String, List<String>> palavrasPorTopico = new LinkedHashMap<>();
    private Channel canal;

    /*
       Cria o classificador e define as palavras-chave de cada topico.
       O topico e "tecnologia.<assunto>", assim o assinante pode assinar um so
       (tecnologia.ia) ou todos de uma vez com o curinga (tecnologia.*).
       Entrada: nome = nome que aparece no terminal.
       Saida: nenhuma.
    */
    public Classificador(String nome) {
        this.nome = nome;
        palavrasPorTopico.put("tecnologia.ia", List.of(
                "ia", "inteligencia artificial", "modelo de linguagem", "chatgpt", "chatbot",
                "llm", "machine learning", "rede neural"));
        palavrasPorTopico.put("tecnologia.games", List.of(
                "game", "games", "videogame", "console", "playstation", "xbox", "nintendo",
                "steam", "rpg", "fps", "jogo"));
        palavrasPorTopico.put("tecnologia.celulares", List.of(
                "celular", "smartphone", "iphone", "android", "samsung", "xiaomi",
                "bateria", "5g", "carregador"));
    }

    /*
       Deixa o texto minusculo, sem acento e sem pontuacao, com um espaco no
       comeco e no fim. Assim da pra procurar " palavra " inteira.
       Entrada: texto = texto original do tweet.
       Saida: texto normalizado.
    */
    private String normalizar(String texto) {
        String semAcento = Normalizer.normalize(texto.toLowerCase(), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "");
        String soLetras = semAcento.replaceAll("[^a-z0-9]+", " ");
        return " " + soLetras.trim() + " ";
    }

    /*
       Descobre o topico do tweet: o primeiro topico que tiver alguma das
       palavras-chave no texto.
       Entrada: texto = texto do tweet.
       Saida: nome do topico (ex: "tecnologia.ia"), ou null se nao achou.
    */
    public String classificar(String texto) {
        String textoNormalizado = normalizar(texto);
        for (Map.Entry<String, List<String>> topico : palavrasPorTopico.entrySet()) {
            for (String palavra : topico.getValue()) {
                if (textoNormalizado.contains(" " + palavra + " ")) {
                    return topico.getKey();
                }
            }
        }
        return null;
    }

    /*
       Trata um tweet que chegou da fila: classifica e publica no topico, ou
       descarta se nao tiver topico.
       Entrada: tweet = tweet recebido.
       Saida: nenhuma.
    */
    private void tratarTweet(Tweet tweet) throws Exception {
        String topico = classificar(tweet.getTexto());
        if (topico == null) {
            System.out.println("[" + nome + "] #" + tweet.getId() + " sem topico, descartado");
            return;
        }
        tweet.setTopico(topico);
        canal.basicPublish(EXCHANGE_TOPICOS, topico, null, tweet.paraJson());
        System.out.println("[" + nome + "] #" + tweet.getId() + " -> " + topico);
    }

    /*
       Conecta no RabbitMQ, cria a fila e a exchange se
       ainda nao existirem e fica esperando os tweets.
       Entrada: nenhuma.
       Saida: nenhuma.
    */
    public void iniciar() throws Exception {
        ConnectionFactory fabrica = new ConnectionFactory();
        fabrica.setHost(RABBITMQ_HOST);
        Connection conexao = fabrica.newConnection();
        canal = conexao.createChannel();
        canal.queueDeclare(FILA_TWEETS, true, false, false, null);
        canal.exchangeDeclare(EXCHANGE_TOPICOS, "topic", true);
        canal.basicQos(1); // pega um tweet por vez, pra dividir certinho entre os classificadores

        // isso roda pra cada tweet que chega da fila
        DeliverCallback quandoChegar = (tag, mensagem) -> {
            try {
                tratarTweet(Tweet.deJson(mensagem.getBody()));
            } catch (Exception erro) {
                System.out.println("[" + nome + "] mensagem invalida, descartada");
            }
            canal.basicAck(mensagem.getEnvelope().getDeliveryTag(), false);
        };
        canal.basicConsume(FILA_TWEETS, false, quandoChegar, tag -> { });
        System.out.println("[" + nome + "] esperando tweets na fila '" + FILA_TWEETS + "'... (Ctrl+C pra sair)");
    }

    /*
       Ponto de entrada.
       Entrada: args[0] = nome do classificador (opcional, padrao "classificador").
       Saida: nenhuma.
    */
    public static void main(String[] args) throws Exception {
        String nome = args.length > 0 ? args[0] : "classificador";
        new Classificador(nome).iniciar();
    }
}
