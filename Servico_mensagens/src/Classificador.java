/*
 * Descricao: classificador de tweets (passos 3 e 4 da figura).
 *            Consome a fila "tweets", descobre o topico pelo numero de palavras-chave
 *            q aparecem no texto e publica na exchange de topicos. Se nao achar topico
 *            o tweet e descartado. Da pra subir varios classificadores ao mesmo tempo,
 *            o rabbit divide as msgs entre eles.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 */

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.DeliverCallback;
import com.rabbitmq.client.MessageProperties;

import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class Classificador {

    /**
     * Conta quantas vezes as palavras-chave aparecem no texto.
     *
     * @param textoNormalizado texto minusculo e sem acento
     * @param palavrasChave    palavras do topico
     * @return total de ocorrencias
     */
    public static int contarPalavras(String textoNormalizado, List<String> palavrasChave) {
        int total = 0;
        for (String palavra : palavrasChave) {
            Matcher procurador = Pattern.compile("\\b" + Pattern.quote(palavra) + "\\b").matcher(textoNormalizado);
            while (procurador.find()) {
                total++;
            }
        }
        return total;
    }

    /**
     * Descobre o topico principal do tweet. Fica com o topico q teve mais
     * palavras-chave. Se empatar fica o primeiro na ordem da Configuracao.
     *
     * @param texto texto do tweet (pode vir com acento, eu normalizo aq)
     * @return nome do topico, ou null se nao achou nada
     */
    public static String classificarTweet(String texto) {
        String textoNormalizado = Configuracao.normalizarTexto(texto);
        String melhorTopico = null;
        int maiorPontuacao = 0;
        for (Map.Entry<String, List<String>> topico : Configuracao.PALAVRAS_POR_TOPICO.entrySet()) {
            int pontuacao = contarPalavras(textoNormalizado, topico.getValue());
            if (pontuacao > maiorPontuacao) {
                melhorTopico = topico.getKey();
                maiorPontuacao = pontuacao;
            }
        }
        return melhorTopico;
    }

    /**
     * Ponto de entrada. Conecta no rabbit e fica consumindo a fila ate dar Ctrl+C.
     * Uso: java Classificador [--nome classificador-1]
     *
     * @param args argumentos da linha de comando
     * @throws Exception se der erro de conexao
     */
    public static void main(String[] args) throws Exception {
        String nomeClassificador = "classificador-" + ProcessHandle.current().pid();
        if (args.length >= 2 && args[0].equals("--nome")) {
            nomeClassificador = args[1];
        }
        final String nome = nomeClassificador;

        Connection conexao = Configuracao.abrirConexao();
        Channel canal = conexao.createChannel();
        Configuracao.declararEstrutura(canal);

        // pego uma msg por vez, assim se tiver varios classificadores fica dividido certinho
        canal.basicQos(1);

        // aq e o q roda pra cada msg q chega da fila
        DeliverCallback tratarMensagem = (tag, entrega) -> {
            long etiquetaEntrega = entrega.getEnvelope().getDeliveryTag();
            Tweet tweet;
            try {
                tweet = Tweet.deBytes(entrega.getBody());
            } catch (RuntimeException erro) {
                // se vier lixo na fila eu descarto pra nao travar o consumo
                System.out.println("[" + nome + "] msg invalida, descartada");
                canal.basicAck(etiquetaEntrega, false);
                return;
            }

            String topico = tweet == null ? null : classificarTweet(tweet.getTexto() == null ? "" : tweet.getTexto());
            if (topico == null) {
                System.out.println("[" + nome + "] sem topico, descartado #"
                        + (tweet == null ? "?" : tweet.getId() + ": " + tweet.getTexto()));
            } else {
                tweet.setTopico(topico);
                tweet.setClassificador(nome);
                canal.basicPublish(Configuracao.EXCHANGE_TOPICOS, topico,
                        MessageProperties.PERSISTENT_TEXT_PLAIN, tweet.paraBytes());
                System.out.println("[" + nome + "] #" + tweet.getId() + " -> " + topico);
            }

            // so confirmo depois de publicar, assim se cair no meio a msg volta pra fila
            canal.basicAck(etiquetaEntrega, false);
        };

        canal.basicConsume(Configuracao.FILA_TWEETS, false, tratarMensagem, tag -> { });

        // fecho a conexao direitinho quando der Ctrl+C
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            System.out.println("[" + nome + "] saindo");
            try {
                conexao.close();
            } catch (Exception ignorado) {
                // ja ta fechando, nao tem o q fazer
            }
        }));

        System.out.println("[" + nome + "] esperando tweets na fila '" + Configuracao.FILA_TWEETS + "'... (Ctrl+C pra sair)");
    }
}
