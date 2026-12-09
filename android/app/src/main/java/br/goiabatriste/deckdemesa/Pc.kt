package br.goiabatriste.deckdemesa

import android.net.Uri
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.SocketTimeoutException
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.X509TrustManager

/** O PC pareado: onde ele está e qual certificado ele precisa apresentar. */
data class Pc(val host: String, val porta: Int, val digital: String) {
    val url get() = "https://$host:$porta"
}

/** Conteúdo do QR code gerado pelo app do PC. */
data class Convite(val hosts: List<String>, val porta: Int, val digital: String, val codigo: String)

private const val PORTA_BUSCA = 3444
private val IP_LOCAL = Regex("""^(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$""")

fun lerConvite(texto: String): Convite? {
    val uri = Uri.parse(texto)
    if (uri.scheme != "deckdemesa" || uri.host != "parear") return null
    val hosts = uri.getQueryParameter("h").orEmpty().split(",").filter { IP_LOCAL.matches(it) }
    val porta = uri.getQueryParameter("p")?.toIntOrNull()?.takeIf { it in 1..65535 } ?: return null
    val digital = uri.getQueryParameter("f")?.takeIf { Regex("[a-f0-9]{64}").matches(it) } ?: return null
    val codigo = uri.getQueryParameter("c")?.takeIf { Regex("""\d{8}""").matches(it) } ?: return null
    if (hosts.isEmpty()) return null
    return Convite(hosts.take(4), porta, digital, codigo)
}

fun sha256(dados: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(dados).joinToString("") { "%02x".format(it) }

/** Só aceita o certificado exato que veio no QR code. */
private class SoEsteCertificado(private val digital: String) : X509TrustManager {
    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) =
        throw CertificateException("não usado")

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
        val cert = chain?.firstOrNull() ?: throw CertificateException("sem certificado")
        if (sha256(cert.encoded) != digital) throw CertificateException("certificado diferente")
    }

    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
}

/** Há um Deck de Mesa com o certificado certo nesse endereço? Não chamar na thread da tela. */
fun responde(pc: Pc): Boolean = try {
    val contexto = SSLContext.getInstance("TLS")
    contexto.init(null, arrayOf(SoEsteCertificado(pc.digital)), null)
    (contexto.socketFactory.createSocket() as SSLSocket).use { s ->
        s.connect(InetSocketAddress(pc.host, pc.porta), 2500)
        s.soTimeout = 2500
        s.startHandshake()
    }
    true
} catch (e: Exception) {
    false
}

/** Pergunta na rede Wi-Fi onde está o PC (para quando o IP dele muda). */
fun procurar(digital: String): Pc? = try {
    DatagramSocket().use { s ->
        s.broadcast = true
        s.soTimeout = 500
        val pergunta = "DECKDEMESA?".toByteArray()
        val destinos = mutableSetOf(InetAddress.getByName("255.255.255.255"))
        NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
            .filter { it.isUp && !it.isLoopback }
            .forEach { placa -> placa.interfaceAddresses.forEach { a -> a.broadcast?.let(destinos::add) } }
        destinos.forEach {
            runCatching { s.send(DatagramPacket(pergunta, pergunta.size, it, PORTA_BUSCA)) }
        }

        val fim = System.currentTimeMillis() + 2500
        var achado: Pc? = null
        while (achado == null && System.currentTimeMillis() < fim) {
            val pacote = DatagramPacket(ByteArray(256), 256)
            try {
                s.receive(pacote)
            } catch (e: SocketTimeoutException) {
                continue
            }
            val partes = String(pacote.data, 0, pacote.length).split(" ")
            val host = pacote.address.hostAddress ?: continue
            val porta = partes.getOrNull(1)?.toIntOrNull() ?: continue
            if (partes.size == 3 && partes[0] == "DECKDEMESA" && partes[2] == digital && IP_LOCAL.matches(host)) {
                // a resposta é só uma pista: quem confirma é o certificado
                achado = Pc(host, porta, digital).takeIf { responde(it) }
            }
        }
        achado
    }
} catch (e: Exception) {
    null
}
