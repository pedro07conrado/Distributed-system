/*
 * Descricao: modelo do tweet q anda pelas filas. E esse objeto q vira json
 *            na hora de mandar pro rabbit e volta a ser objeto na hora de ler.
 * Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
 * Data de criacao: 02/12/2026
 * Atualizacoes:
 *     02/12/2026 - versao inicial
 */

import com.google.gson.Gson;

import java.nio.charset.StandardCharsets;

public class Tweet {

    private static final Gson CONVERSOR_JSON = new Gson();

    private String id;
    private String usuario;
    private String texto;
    private String data;
    // esses dois so sao preenchidos pelo classificador
    private String topico;
    private String classificador;

    /**
     * Cria o tweet ja reduzido (so com o q a gente usa).
     *
     * @param id      id do tweet
     * @param usuario quem escreveu
     * @param texto   texto do tweet
     * @param data    data de criacao
     */
    public Tweet(String id, String usuario, String texto, String data) {
        this.id = id;
        this.usuario = usuario;
        this.texto = texto;
        this.data = data;
    }

    /**
     * Transforma o tweet em json pra mandar pela fila.
     *
     * @return bytes do json em utf-8
     */
    public byte[] paraBytes() {
        return CONVERSOR_JSON.toJson(this).getBytes(StandardCharsets.UTF_8);
    }

    /**
     * Le o tweet q veio da fila.
     *
     * @param corpo bytes do json em utf-8
     * @return tweet montado
     */
    public static Tweet deBytes(byte[] corpo) {
        return CONVERSOR_JSON.fromJson(new String(corpo, StandardCharsets.UTF_8), Tweet.class);
    }

    public String getId() {
        return id;
    }

    public String getUsuario() {
        return usuario;
    }

    public String getTexto() {
        return texto;
    }

    public String getData() {
        return data;
    }

    public String getTopico() {
        return topico;
    }

    public void setTopico(String topico) {
        this.topico = topico;
    }

    public String getClassificador() {
        return classificador;
    }

    public void setClassificador(String classificador) {
        this.classificador = classificador;
    }
}
