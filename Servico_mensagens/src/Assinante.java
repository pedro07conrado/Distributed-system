/*
 * Descricao: assinante de topicos (passo 5 da figura).
 *            Cada assinante tem uma fila propria e duravel (assinante.<nome>) ligada
 *            aos topicos q ele escolheu. Como a fila fica no rabbit, a assinatura vale
 *            mesmo com o assinante desligado: quando ele volta recebe o q chegou.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 */

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.DeliverCallback;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

public class Assinante {

    /**
     * Monta o nome da fila do assinante.
     *
     * @param nomeAssinante nome do assinante, ex: pedro
     * @return nome da fila, ex: assinante.pedro
     */
    public static String nomeFilaAssinante(String nomeAssinante) {
        return Configuracao.PREFIXO_FILA_ASSINANTE + nomeAssinante;
    }

    /**
     * Cria a fila do assinante (se nao existir) e liga ela em cada topico.
     * E aq q a assinatura e registrada no servico de mensagens.
     *
     * @param canal         canal aberto
     * @param nomeAssinante nome do assinante
     * @param topicos       topicos q ele quer receber
     * @return nome da fila criada
     * @throws IOException se o rabbit recusar
     */
    public static String assinarTopicos(Channel canal, String nomeAssinante, List<String> topicos) throws IOException {
        String fila = nomeFilaAssinante(nomeAssinante);
        canal.queueDeclare(fila, true, false, false, null);
        for (String topico : topicos) {
            canal.queueBind(fila, Configuracao.EXCHANGE_TOPICOS, topico);
        }
        return fila;
    }

    /**
     * Tira a ligacao da fila do assinante com os topicos passados.
     *
     * @param canal         canal aberto
     * @param nomeAssinante nome do assinante
     * @param topicos       topicos q ele nao quer mais
     * @throws IOException se o rabbit recusar
     */
    public static void cancelarTopicos(Channel canal, String nomeAssinante, List<String> topicos) throws IOException {
        String fila = nomeFilaAssinante(nomeAssinante);
        for (String topico : topicos) {
            canal.queueUnbind(fila, Configuracao.EXCHANGE_TOPICOS, topico);
        }
    }

    /**
     * Confere se o topico existe na Configuracao. Se nao existir eu paro o programa.
     *
     * @param topico topico digitado
     * @return o mesmo topico em minusculo
     */
    private static String validarTopico(String topico) {
        String topicoMinusculo = topico.toLowerCase();
        if (!Configuracao.PALAVRAS_POR_TOPICO.containsKey(topicoMinusculo)) {
            System.err.println("topico invalido: " + topico + ". disponiveis: "
                    + String.join(", ", Configuracao.PALAVRAS_POR_TOPICO.keySet()));
            System.exit(1);
        }
        return topicoMinusculo;
    }

    /**
     * Mostra como usa o programa e sai.
     */
    private static void mostrarUso() {
        System.err.println("uso: java Assinante --nome <nome> [topicos...] [--cancelar topicos...] [--apenas-assinar]");
        System.err.println("topicos: " + String.join(", ", Configuracao.PALAVRAS_POR_TOPICO.keySet()));
        System.exit(1);
    }

    /**
     * Ponto de entrada. Registra a assinatura e fica recebendo os tweets.
     * Com --apenas-assinar ele so registra e sai (pra mostrar a assinatura previa).
     *
     * @param args argumentos da linha de comando
     * @throws Exception se der erro de conexao
     */
    public static void main(String[] args) throws Exception {
        String nomeAssinante = null;
        List<String> topicosAssinar = new ArrayList<>();
        List<String> topicosCancelar = new ArrayList<>();
        boolean apenasAssinar = false;
        boolean lendoCancelar = false;

        // aq eu leio os argumentos na mao, nao precisa de lib pra isso
        for (int indice = 0; indice < args.length; indice++) {
            String argumento = args[indice];
            if (argumento.equals("--nome") && indice + 1 < args.length) {
                nomeAssinante = args[++indice];
            } else if (argumento.equals("--apenas-assinar")) {
                apenasAssinar = true;
            } else if (argumento.equals("--cancelar")) {
                lendoCancelar = true;
            } else if (lendoCancelar) {
                topicosCancelar.add(validarTopico(argumento));
            } else {
                topicosAssinar.add(validarTopico(argumento));
            }
        }
        if (nomeAssinante == null) {
            mostrarUso();
        }
        final String nome = nomeAssinante;

        Connection conexao = Configuracao.abrirConexao();
        Channel canal = conexao.createChannel();
        Configuracao.declararEstrutura(canal);

        String fila = assinarTopicos(canal, nome, topicosAssinar);
        if (!topicosCancelar.isEmpty()) {
            cancelarTopicos(canal, nome, topicosCancelar);
            System.out.println("[" + nome + "] cancelou: " + String.join(", ", topicosCancelar));
        }
        if (!topicosAssinar.isEmpty()) {
            System.out.println("[" + nome + "] assinou: " + String.join(", ", topicosAssinar) + " (fila " + fila + ")");
        }

        if (apenasAssinar) {
            conexao.close();
            return;
        }

        // callback q roda quando chega tweet de um topico assinado, so imprime na tela
        DeliverCallback mostrarTweet = (tag, entrega) -> {
            Tweet tweet = Tweet.deBytes(entrega.getBody());
            String topico = tweet.getTopico() != null ? tweet.getTopico() : entrega.getEnvelope().getRoutingKey();
            System.out.println("[" + topico + "] @" + tweet.getUsuario() + ": " + tweet.getTexto());
            canal.basicAck(entrega.getEnvelope().getDeliveryTag(), false);
        };
        canal.basicConsume(fila, false, mostrarTweet, tag -> { });

        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            System.out.println("[" + nome + "] saindo (a assinatura continua salva no rabbit)");
            try {
                conexao.close();
            } catch (Exception ignorado) {
                // ja ta fechando, nao tem o q fazer
            }
        }));

        System.out.println("[" + nome + "] esperando tweets... (Ctrl+C pra sair)");
    }
}
