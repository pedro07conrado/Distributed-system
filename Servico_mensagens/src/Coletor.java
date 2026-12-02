/*
 * Descricao: coletor de tweets (passos 1 e 2 da figura).
 *            Le os tweets de um arquivo json, filtra pelas palavras-chave dos
 *            topicos de interesse, normaliza e manda pra fila "tweets" no RabbitMQ.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 */

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.MessageProperties;

import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

public class Coletor {

    private static final String ARQUIVO_PADRAO = "dados/tweets.json";
    private static final long INTERVALO_PADRAO_MS = 500;

    /**
     * Le o arquivo json e devolve a lista de tweets do jeito q vieram.
     * Aceito tanto uma lista direto quanto {"tweets": [...]}.
     *
     * @param caminhoArquivo caminho do json
     * @return lista de objetos json
     * @throws Exception se nao conseguir ler o arquivo
     */
    public static List<JsonObject> carregarTweets(String caminhoArquivo) throws Exception {
        try (Reader leitor = Files.newBufferedReader(Path.of(caminhoArquivo), StandardCharsets.UTF_8)) {
            JsonElement conteudo = JsonParser.parseReader(leitor);
            JsonArray lista = conteudo.isJsonArray()
                    ? conteudo.getAsJsonArray()
                    : conteudo.getAsJsonObject().getAsJsonArray("tweets");

            List<JsonObject> tweets = new ArrayList<>();
            for (JsonElement elemento : lista) {
                tweets.add(elemento.getAsJsonObject());
            }
            return tweets;
        }
    }

    /**
     * Junta as palavras de todos os topicos com as palavras gerais de esporte.
     * E isso q o coletor usa pra decidir se o tweet interessa.
     *
     * @return palavras-chave da coleta
     */
    public static List<String> montarPalavrasColeta() {
        List<String> palavras = new ArrayList<>(Configuracao.PALAVRAS_GERAIS_COLETA);
        for (List<String> palavrasDoTopico : Configuracao.PALAVRAS_POR_TOPICO.values()) {
            palavras.addAll(palavrasDoTopico);
        }
        return palavras;
    }

    /**
     * Ve se o tweet tem pelo menos uma das palavras da coleta.
     * Uso \b pra nao pegar pedaco de palavra (tipo "set" dentro de "setembro").
     *
     * @param textoNormalizado texto ja minusculo e sem acento
     * @param palavrasColeta   palavras-chave
     * @return true se achou alguma palavra
     */
    public static boolean tweetInteressa(String textoNormalizado, List<String> palavrasColeta) {
        for (String palavra : palavrasColeta) {
            if (Pattern.compile("\\b" + Pattern.quote(palavra) + "\\b").matcher(textoNormalizado).find()) {
                return true;
            }
        }
        return false;
    }

    /**
     * Pega o primeiro campo de texto q existir no json (pra aceitar formatos diferentes).
     *
     * @param objeto json do tweet
     * @param campos nomes possiveis do campo, em ordem de preferencia
     * @return valor do campo ou null se nenhum existir
     */
    private static String lerCampo(JsonObject objeto, String... campos) {
        for (String campo : campos) {
            if (objeto.has(campo) && !objeto.get(campo).isJsonNull() && objeto.get(campo).isJsonPrimitive()) {
                return objeto.get(campo).getAsString();
            }
        }
        return null;
    }

    /**
     * Reduz o tweet so pro q a gente usa (id, usuario, texto e data).
     * Tb aceita o formato da api do twitter (text / full_text / user.screen_name).
     *
     * @param tweetOriginal json do tweet como veio do arquivo
     * @return tweet reduzido, ou null se nao tiver texto
     */
    public static Tweet preprocessarTweet(JsonObject tweetOriginal) {
        String texto = lerCampo(tweetOriginal, "texto", "full_text", "text");
        if (texto == null || texto.isBlank()) {
            return null;
        }

        String usuario = lerCampo(tweetOriginal, "usuario");
        if (usuario == null && tweetOriginal.has("user") && tweetOriginal.get("user").isJsonObject()) {
            usuario = lerCampo(tweetOriginal.getAsJsonObject("user"), "screen_name");
        }

        String id = lerCampo(tweetOriginal, "id");
        String data = lerCampo(tweetOriginal, "data", "created_at");

        return new Tweet(
                id == null ? "" : id,
                usuario == null ? "desconhecido" : usuario,
                texto.trim().replaceAll("\\s+", " "),
                data == null ? "" : data);
    }

    /**
     * Publica o tweet na fila "tweets". Mando como persistente
     * pra nao perder se o rabbit reiniciar.
     *
     * @param canal canal aberto
     * @param tweet tweet ja preprocessado
     * @throws Exception se der erro no publish
     */
    private static void enviarTweet(Channel canal, Tweet tweet) throws Exception {
        canal.basicPublish("", Configuracao.FILA_TWEETS, MessageProperties.PERSISTENT_TEXT_PLAIN, tweet.paraBytes());
    }

    /**
     * Ponto de entrada. Le os argumentos, le o arquivo, filtra e manda um por um pra fila.
     * Uso: java Coletor [--arquivo dados/tweets.json] [--intervalo 500]
     *
     * @param args argumentos da linha de comando
     * @throws Exception se der erro de arquivo ou de conexao
     */
    public static void main(String[] args) throws Exception {
        String caminhoArquivo = ARQUIVO_PADRAO;
        long intervaloMs = INTERVALO_PADRAO_MS;
        for (int indice = 0; indice < args.length - 1; indice++) {
            if (args[indice].equals("--arquivo")) {
                caminhoArquivo = args[indice + 1];
            } else if (args[indice].equals("--intervalo")) {
                intervaloMs = Long.parseLong(args[indice + 1]);
            }
        }

        List<JsonObject> tweets = carregarTweets(caminhoArquivo);
        List<String> palavrasColeta = montarPalavrasColeta();
        int totalEnviados = 0;
        int totalIgnorados = 0;

        try (Connection conexao = Configuracao.abrirConexao(); Channel canal = conexao.createChannel()) {
            Configuracao.declararEstrutura(canal);

            for (JsonObject tweetOriginal : tweets) {
                Tweet tweet = preprocessarTweet(tweetOriginal);
                if (tweet == null || !tweetInteressa(Configuracao.normalizarTexto(tweet.getTexto()), palavrasColeta)) {
                    totalIgnorados++;
                    continue;
                }

                enviarTweet(canal, tweet);
                totalEnviados++;
                System.out.println("[coletor] enviado #" + tweet.getId() + " @" + tweet.getUsuario() + ": " + tweet.getTexto());
                if (intervaloMs > 0) {
                    Thread.sleep(intervaloMs);
                }
            }
        }

        System.out.println("[coletor] fim. enviados=" + totalEnviados + " ignorados=" + totalIgnorados);
    }
}
