/*
 * Descricao: configuracoes q todo mundo usa (coletor, classificador e assinante).
 *            Aq fica o endereco do RabbitMQ, o nome da fila, da exchange de topicos
 *            e as palavras-chave de cada topico. Tb tem os metodos q abrem a conexao
 *            e criam a fila/exchange.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 */

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;

import java.io.IOException;
import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeoutException;

public final class Configuracao {

    // da pra trocar pelo ambiente se o rabbit estiver em outra maquina
    public static final String RABBITMQ_HOST = lerAmbiente("RABBITMQ_HOST", "localhost");
    public static final int RABBITMQ_PORTA = Integer.parseInt(lerAmbiente("RABBITMQ_PORTA", "5672"));
    public static final String RABBITMQ_USUARIO = lerAmbiente("RABBITMQ_USUARIO", "guest");
    public static final String RABBITMQ_SENHA = lerAmbiente("RABBITMQ_SENHA", "guest");

    // fila onde o coletor joga os tweets (passo 2 da figura)
    public static final String FILA_TWEETS = "tweets";

    // exchange do tipo topic onde o classificador publica (passo 4 da figura)
    public static final String EXCHANGE_TOPICOS = "tweets.topicos";

    // prefixo da fila de cada assinante, ex: assinante.pedro
    public static final String PREFIXO_FILA_ASSINANTE = "assinante.";

    // palavras-chave de cada topico, usadas pelo classificador
    // tudo minusculo e sem acento pq o texto do tweet e normalizado antes
    public static final Map<String, List<String>> PALAVRAS_POR_TOPICO = new LinkedHashMap<>();

    static {
        PALAVRAS_POR_TOPICO.put("futebol", List.of(
                "futebol", "gol", "golaco", "brasileirao", "libertadores", "atacante",
                "goleiro", "escanteio", "penalti", "flamengo", "palmeiras", "corinthians",
                "copa do brasil", "zagueiro", "impedimento", "var"));
        PALAVRAS_POR_TOPICO.put("volei", List.of(
                "volei", "voleibol", "saque", "levantador", "levantadora", "bloqueio",
                "libero", "superliga", "ponteira", "oposto", "cortada", "set"));
        PALAVRAS_POR_TOPICO.put("basquete", List.of(
                "basquete", "nba", "nbb", "cesta", "enterrada", "rebote", "garrafao",
                "arremesso", "triplo", "lance livre"));
    }

    // palavras q o coletor usa pra pegar tweets de esporte em geral junto com as de cima.
    // assim alguns passam no coletor mas o classificador nao acha topico e descarta
    public static final List<String> PALAVRAS_GERAIS_COLETA = List.of(
            "jogo", "partida", "campeonato", "placar", "torcida", "time", "rodada",
            "final", "esporte");

    private Configuracao() {
        // so tem coisa estatica, nao precisa instanciar
    }

    /**
     * Le uma variavel de ambiente e se nao tiver devolve o valor padrao.
     *
     * @param nomeVariavel nome da variavel de ambiente
     * @param valorPadrao  valor usado se ela nao existir
     * @return valor da variavel ou o padrao
     */
    private static String lerAmbiente(String nomeVariavel, String valorPadrao) {
        String valor = System.getenv(nomeVariavel);
        return (valor == null || valor.isBlank()) ? valorPadrao : valor;
    }

    /**
     * Deixa o texto minusculo, sem acento e sem espaco sobrando.
     * Uso isso no coletor e no classificador pra comparar palavra-chave.
     *
     * @param texto texto original do tweet
     * @return texto normalizado
     */
    public static String normalizarTexto(String texto) {
        String semAcento = Normalizer.normalize(texto, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "");
        return semAcento.toLowerCase().trim().replaceAll("\\s+", " ");
    }

    /**
     * Abre a conexao com o RabbitMQ usando as configs la de cima.
     *
     * @return conexao aberta (quem chama fecha depois)
     * @throws IOException      se der erro de rede
     * @throws TimeoutException se o rabbit nao responder
     */
    public static Connection abrirConexao() throws IOException, TimeoutException {
        ConnectionFactory fabrica = new ConnectionFactory();
        fabrica.setHost(RABBITMQ_HOST);
        fabrica.setPort(RABBITMQ_PORTA);
        fabrica.setUsername(RABBITMQ_USUARIO);
        fabrica.setPassword(RABBITMQ_SENHA);
        return fabrica.newConnection();
    }

    /**
     * Cria a fila de tweets e a exchange de topicos se ainda nao existirem.
     * Todo mundo chama isso, entao tanto faz a ordem q sobe os programas.
     *
     * @param canal canal aberto no rabbit
     * @throws IOException se o rabbit recusar a declaracao
     */
    public static void declararEstrutura(Channel canal) throws IOException {
        canal.queueDeclare(FILA_TWEETS, true, false, false, null);
        canal.exchangeDeclare(EXCHANGE_TOPICOS, "topic", true);
    }
}
