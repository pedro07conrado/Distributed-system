"""
Descricao: testes simples do filtro e do preprocessamento do coletor.
           Nao precisa do RabbitMQ rodando.
Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
Data de criacao: 02/12/2026
Atualizacoes:
    02/12/2026 - versao inicial
"""

import unittest

from coletor import normalizar_texto, preprocessar_tweet, tweet_interessa


class TestesColetor(unittest.TestCase):
    """Aq eu testo o filtro e o preprocessamento do coletor."""

    def test_normaliza_acento(self):
        """Tira acento e deixa minusculo."""
        self.assertEqual(normalizar_texto("  Golaço do  VÔLEI "), "golaco do volei")

    def test_filtro_ignora_assunto_fora(self):
        """Tweet de receita nao pode passar no filtro."""
        self.assertFalse(tweet_interessa(normalizar_texto("Fiz um bolo de cenoura")))

    def test_filtro_aceita_palavra_geral(self):
        """Palavra geral (jogo) passa no coletor mesmo sem topico."""
        self.assertTrue(tweet_interessa(normalizar_texto("Que jogo chato")))

    def test_filtro_nao_pega_pedaco(self):
        """'gol' nao pode casar dentro de 'golfe'."""
        self.assertFalse(tweet_interessa(normalizar_texto("Aula de golfe amanha")))

    def test_preprocessa_formato_api(self):
        """Tweet no formato da api do twitter vira o formato reduzido."""
        tweet = preprocessar_tweet({"id": 7, "user": {"screen_name": "fulano"}, "full_text": "  Gol   do time "})
        self.assertEqual(tweet, {"id": "7", "usuario": "fulano", "texto": "Gol do time", "data": ""})


if __name__ == "__main__":
    unittest.main()
