/*
   Descricao: classe que representa um tweet. E esse objeto que vira JSON pra
              andar pelo RabbitMQ e volta a ser objeto quando chega.
   Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
   Data de criacao: 02/12/2026
   Ultima atualizacao: 02/12/2026
*/

import com.google.gson.Gson;

import java.nio.charset.StandardCharsets;

public class Tweet {

    private static final Gson GSON = new Gson();

    private String id;
    private String usuario;
    private String texto;
    private String data;
    private String topico; // preenchido pelo classificador

    /*
       Converte o JSON que veio da fila num objeto Tweet.
       Entrada: corpo = bytes da mensagem (JSON em UTF-8).
       Saida: o Tweet montado.
    */
    public static Tweet deJson(byte[] corpo) {
        return GSON.fromJson(new String(corpo, StandardCharsets.UTF_8), Tweet.class);
    }

    /*
       Converte este tweet em JSON pra mandar pelo RabbitMQ.
       Entrada: nenhuma.
       Saida: bytes do JSON em UTF-8.
    */
    public byte[] paraJson() {
        return GSON.toJson(this).getBytes(StandardCharsets.UTF_8);
    }

    /* Entrada: nenhuma. Saida: id do tweet. */
    public String getId() {
        return id;
    }

    /* Entrada: nenhuma. Saida: texto do tweet. */
    public String getTexto() {
        return texto;
    }

    /* Entrada: topico = topico encontrado pelo classificador. Saida: nenhuma. */
    public void setTopico(String topico) {
        this.topico = topico;
    }
}
