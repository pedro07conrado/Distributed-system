/*
 * Descricao: testes simples do classificador e do filtro do coletor.
 *            Nao precisa do RabbitMQ rodando, so testa a logica das palavras-chave.
 *            Fiz sem JUnit pra nao precisar de mais lib.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 */

import com.google.gson.JsonParser;

import java.util.List;
import java.util.Objects;

public class TesteClassificador {

    private static int totalFalhas = 0;

    /**
     * Compara o esperado com o obtido e imprime ok ou falhou.
     *
     * @param descricao o q ta sendo testado
     * @param esperado  valor q deveria dar
     * @param obtido    valor q deu
     */
    private static void conferir(String descricao, Object esperado, Object obtido) {
        if (Objects.equals(esperado, obtido)) {
            System.out.println("ok      " + descricao);
        } else {
            System.out.println("FALHOU  " + descricao + " (esperado=" + esperado + ", obtido=" + obtido + ")");
            totalFalhas++;
        }
    }

    /**
     * Roda todos os testes. Sai com codigo 1 se algum falhar.
     *
     * @param args nao usa
     */
    public static void main(String[] args) {
        conferir("futebol com acento", "futebol", Classificador.classificarTweet("Que golaço do Flamengo!"));
        conferir("volei", "volei", Classificador.classificarTweet("Bloqueio e saque decidiram no vôlei"));
        conferir("basquete", "basquete", Classificador.classificarTweet("Enterrada no NBB"));
        conferir("sem topico vira null", null, Classificador.classificarTweet("Que jogo chato hoje"));
        conferir("nao pega pedaco de palavra", null, Classificador.classificarTweet("Viagem marcada pra setembro"));

        List<String> palavrasColeta = Coletor.montarPalavrasColeta();
        conferir("coletor ignora assunto fora", false,
                Coletor.tweetInteressa(Configuracao.normalizarTexto("Fiz um bolo de cenoura"), palavrasColeta));
        conferir("coletor aceita palavra geral", true,
                Coletor.tweetInteressa(Configuracao.normalizarTexto("Que jogo chato"), palavrasColeta));

        Tweet tweetApi = Coletor.preprocessarTweet(JsonParser.parseString(
                "{\"id\": 7, \"user\": {\"screen_name\": \"fulano\"}, \"full_text\": \"  Gol   do time \"}").getAsJsonObject());
        conferir("formato da api: usuario", "fulano", tweetApi.getUsuario());
        conferir("formato da api: texto", "Gol do time", tweetApi.getTexto());
        conferir("formato da api: id", "7", tweetApi.getId());

        System.out.println(totalFalhas == 0 ? "\ntodos os testes passaram" : "\nfalhas: " + totalFalhas);
        if (totalFalhas > 0) {
            System.exit(1);
        }
    }
}
