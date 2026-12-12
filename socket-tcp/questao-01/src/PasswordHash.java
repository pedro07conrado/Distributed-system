/*
 * Arquivo: PasswordHash.java
 * Descricao: classe utilitaria que compara dois hashes SHA-512 (em hexadecimal).
 *            O cliente manda o hash da senha, nunca a senha pura, e o servidor
 *            so confere se o hash recebido bate com o que esta guardado.
 * Autor: Pedro Conrado
 * Data de criacao: 25/11/2026
 * Atualizacoes: 27/11/2026
 */

import java.security.MessageDigest;
import java.util.HexFormat;

/**
 * PasswordHash: comparacao segura de hashes de senha.
 */
public class PasswordHash {

    /**
     * Compara o hash que veio do cliente com o hash salvo no servidor. Os dois
     * precisam ter 128 caracteres hexadecimais (SHA-512), senao ja retorna false.
     * A comparacao usa MessageDigest.isEqual pra levar o mesmo tempo
     * independente de onde os valores diferem.
     *
     * @param receivedHash hash SHA-512 em hexadecimal enviado pelo cliente
     * @param savedHash    hash SHA-512 em hexadecimal guardado no users.properties
     * @return true se os dois hashes forem validos e iguais; false caso contrario
     */
    public static boolean matches(String receivedHash, String savedHash) {
        if (!receivedHash.matches("[0-9a-fA-F]{128}") || !savedHash.matches("[0-9a-fA-F]{128}")) {
            return false;
        }

        byte[] received = HexFormat.of().parseHex(receivedHash.toLowerCase());
        byte[] saved = HexFormat.of().parseHex(savedHash.toLowerCase());
        return MessageDigest.isEqual(received, saved);
    }
}
