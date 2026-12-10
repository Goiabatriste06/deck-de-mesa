package br.goiabatriste.deckdemesa

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.http.SslCertificate
import android.net.http.SslError
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import java.net.URI
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {

    private lateinit var raiz: FrameLayout
    private var web: WebView? = null
    private val tela = Handler(Looper.getMainLooper())
    private val rede = Executors.newSingleThreadExecutor()
    private val prefs by lazy { getSharedPreferences("deck", MODE_PRIVATE) }

    // muda a cada troca de tela, para descartar respostas de rede atrasadas
    private var vez = 0
    private var visivel = false
    private var falhas = 0

    private val escaner = registerForActivityResult(ScanContract()) { resultado ->
        val texto = resultado.contents ?: return@registerForActivityResult
        val convite = lerConvite(texto)
        if (convite == null) {
            mostrarInicio("Esse QR code não é do Deck de Mesa.")
        } else {
            parear(convite)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        raiz = FrameLayout(this).apply { setBackgroundColor(Color.parseColor("#121214")) }
        setContentView(raiz)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = perguntarSaida()
        })

        if (pcSalvo() == null) mostrarInicio() else conectar()
    }

    override fun onResume() {
        super.onResume()
        visivel = true
        telaCheia()
        tela.postDelayed(vigia, INTERVALO_VIGIA)
    }

    override fun onPause() {
        visivel = false
        tela.removeCallbacks(vigia)
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onWindowFocusChanged(temFoco: Boolean) {
        super.onWindowFocusChanged(temFoco)
        if (temFoco) telaCheia()
    }

    override fun onDestroy() {
        tela.removeCallbacksAndMessages(null)
        rede.shutdownNow()
        web?.destroy()
        super.onDestroy()
    }

    private fun telaCheia() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    // ---------- PC salvo ----------

    private fun pcSalvo(): Pc? {
        val host = prefs.getString("host", null) ?: return null
        val digital = prefs.getString("digital", null) ?: return null
        return Pc(host, prefs.getInt("porta", 3443), digital)
    }

    private fun salvar(pc: Pc) {
        prefs.edit().putString("host", pc.host).putInt("porta", pc.porta).putString("digital", pc.digital).apply()
    }

    private fun esquecer() {
        prefs.edit().clear().apply()
        CookieManager.getInstance().removeAllCookies(null)
        mostrarInicio()
    }

    /** O IP mudou: leva a chave do pareamento para o endereço novo. */
    private fun mudarEndereco(antigo: Pc, novo: Pc) {
        if (antigo.host != novo.host) {
            val cookies = CookieManager.getInstance()
            val chave = cookies.getCookie(antigo.url)?.split(";")?.map { it.trim() }
                ?.firstOrNull { it.startsWith("deck=") }
            if (chave != null) {
                cookies.setCookie(novo.url, "$chave; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=7776000")
                cookies.flush()
            }
        }
        salvar(novo)
    }

    // ---------- conexão ----------

    private fun parear(convite: Convite) {
        val minhaVez = mostrarAviso("Conectando ao PC…")
        rede.execute {
            val pc = convite.hosts.asSequence().map { Pc(it, convite.porta, convite.digital) }
                .firstOrNull { responde(it) } ?: procurar(convite.digital)
            tela.post {
                if (minhaVez != vez) return@post
                if (pc == null) {
                    mostrarInicio("Não achei o PC. Confira se o celular está no mesmo Wi-Fi e se o firewall liberou o Deck de Mesa.")
                } else {
                    CookieManager.getInstance().removeAllCookies(null)
                    salvar(pc)
                    abrirPainel(pc, convite.codigo)
                }
            }
        }
    }

    private fun conectar() {
        val salvo = pcSalvo() ?: return mostrarInicio()
        val minhaVez = mostrarAviso("Procurando o PC…")
        rede.execute {
            val pc = salvo.takeIf { responde(it) } ?: procurar(salvo.digital)
            tela.post {
                if (minhaVez != vez) return@post
                if (pc == null) {
                    mostrarSemPc()
                } else {
                    mudarEndereco(salvo, pc)
                    abrirPainel(pc)
                }
            }
        }
    }

    /** Com o painel aberto, confere de tempos em tempos se o PC mudou de endereço. */
    private val vigia = object : Runnable {
        override fun run() {
            val salvo = pcSalvo()
            val minhaVez = vez
            if (web != null && salvo != null) {
                rede.execute {
                    val ok = responde(salvo)
                    falhas = if (ok) 0 else falhas + 1
                    val novo = if (falhas >= 2) procurar(salvo.digital) else null
                    tela.post {
                        if (minhaVez == vez && novo != null && novo != salvo) {
                            falhas = 0
                            mudarEndereco(salvo, novo)
                            abrirPainel(novo)
                        }
                    }
                }
            }
            if (visivel) tela.postDelayed(this, INTERVALO_VIGIA)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun abrirPainel(pc: Pc, codigo: String? = null) {
        limpar()
        val v = WebView(this)
        v.setBackgroundColor(Color.parseColor("#121214"))
        v.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            textZoom = 100
            mediaPlaybackRequiresUserGesture = false // aviso sonoro de e-mail
            userAgentString = "$userAgentString DeckApp"
        }
        v.webViewClient = object : WebViewClient() {
            // O certificado do PC é próprio: só passa se for exatamente o do pareamento.
            @SuppressLint("WebViewClientOnReceivedSslError")
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                val dados = SslCertificate.saveState(error.certificate)?.getByteArray("x509-certificate")
                if (mesmaOrigem(error.url, pc) && dados != null && sha256(dados) == pc.digital) {
                    handler.proceed()
                } else {
                    handler.cancel()
                    if (view === web) mostrarSemPc()
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                !mesmaOrigem(request.url.toString(), pc)

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame && view === web) mostrarSemPc()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (view === web) conectar()
                return true
            }
        }
        web = v
        raiz.addView(v, FrameLayout.LayoutParams(-1, -1))
        v.loadUrl(if (codigo == null) "${pc.url}/" else "${pc.url}/#c=$codigo")
    }

    private fun mesmaOrigem(url: String, pc: Pc): Boolean = runCatching {
        val u = URI(url.substringBefore('#'))
        u.scheme == "https" && u.host == pc.host && u.port == pc.porta
    }.getOrDefault(false)

    // ---------- telas próprias ----------

    private fun limpar(): Int {
        vez += 1
        falhas = 0
        raiz.removeAllViews()
        web?.destroy()
        web = null
        return vez
    }

    private fun mostrarAviso(texto: String): Int {
        val minhaVez = limpar()
        montar(texto, null)
        return minhaVez
    }

    private fun mostrarInicio(erro: String? = null) {
        limpar()
        montar(
            "Deck de Mesa",
            erro ?: "No PC, abra o Deck de Mesa e clique em Gerar QR code. Depois escaneie o QR code.",
            "Escanear QR code" to { escanear() },
        )
    }

    private fun mostrarSemPc() {
        val minhaVez = limpar()
        montar(
            "Não achei o PC",
            "Confira se o Deck de Mesa está aberto no PC e se o celular está no mesmo Wi-Fi.",
            "Tentar de novo" to { conectar() },
            "Parear de novo" to { esquecer() },
        )
        tela.postDelayed({ if (minhaVez == vez && visivel) conectar() }, 10_000)
    }

    private fun montar(titulo: String, texto: String?, vararg botoes: Pair<String, () -> Unit>) {
        val dp = resources.displayMetrics.density
        fun px(n: Int) = (n * dp).toInt()
        val coluna = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(px(32), px(16), px(32), px(16))
        }
        coluna.addView(TextView(this).apply {
            text = titulo
            textSize = 24f
            setTextColor(Color.parseColor("#ECECEE"))
            gravity = Gravity.CENTER
        })
        if (texto != null) {
            coluna.addView(TextView(this).apply {
                text = texto
                textSize = 15f
                setTextColor(Color.parseColor("#8D8D95"))
                gravity = Gravity.CENTER
                setPadding(0, px(10), 0, px(10))
            })
        }
        botoes.forEachIndexed { i, (rotulo, acao) ->
            val botao = Button(this).apply {
                text = rotulo
                isAllCaps = false
                textSize = 16f
                stateListAnimator = null
                setTextColor(Color.parseColor(if (i == 0) "#121214" else "#ECECEE"))
                background = GradientDrawable().apply {
                    cornerRadius = 14 * dp
                    setColor(Color.parseColor(if (i == 0) "#E9E6DF" else "#242428"))
                }
                setOnClickListener { acao() }
            }
            coluna.addView(botao, LinearLayout.LayoutParams(px(260), px(48)).apply { topMargin = px(8) })
        }
        raiz.addView(coluna, FrameLayout.LayoutParams(-1, -1))
    }

    private fun escanear() {
        escaner.launch(
            ScanOptions()
                .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                .setPrompt("Aponte para o QR code na tela do PC")
                .setBeepEnabled(false),
        )
    }

    private fun perguntarSaida() {
        if (pcSalvo() == null) {
            finish()
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Deck de Mesa")
            .setPositiveButton("Parear outro PC") { _, _ -> esquecer() }
            .setNeutralButton("Sair do app") { _, _ -> finish() }
            .setNegativeButton("Voltar", null)
            .show()
    }

    private companion object {
        const val INTERVALO_VIGIA = 15_000L
    }
}
