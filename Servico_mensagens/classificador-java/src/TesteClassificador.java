/*
 * Descricao: testes simples do classificador.
 *            Nao precisa do RabbitMQ rodando, so testa a logica das palavras-chave.
 *            Fiz sem JUnit pra nao precisar de mais lib.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 *     02/12/2026 - tirei os testes do coletor, agora ele e em python
 */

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
        conferir("ganha o topico com mais palavras", "volei",
                Classificador.classificarTweet("Gol de placa? nao, foi saque, bloqueio e cortada no volei"));

        Tweet tweet = Tweet.deBytes("{\"id\":\"1\",\"usuario\":\"ana\",\"texto\":\"oi\"}".getBytes());
        conferir("le json q vem do coletor python", "ana", tweet.getUsuario());

        System.out.println(totalFalhas == 0 ? "\ntodos os testes passaram" : "\nfalhas: " + totalFalhas);
        if (totalFalhas > 0) {
            System.exit(1);
        }
    }
}
