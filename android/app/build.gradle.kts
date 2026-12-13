plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "br.goiabatriste.deckdemesa"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.goiabatriste.deckdemesa"
        minSdk = 26
        targetSdk = 34
        versionCode = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
        versionName = "1.2.0"
    }

    // Chave própria do dono do projeto (guardada nos "secrets" do GitHub, nunca no repositório).
    // Sem ela o build cai na chave de testes e o APK continua funcionando.
    val chavePropria = System.getenv("DECK_KEYSTORE")?.takeIf { file(it).exists() }
    signingConfigs {
        if (chavePropria != null) {
            create("deck") {
                storeFile = file(chavePropria)
                storePassword = System.getenv("DECK_KEYSTORE_SENHA")
                keyAlias = System.getenv("DECK_KEY_ALIAS")
                keyPassword = System.getenv("DECK_KEY_SENHA")
            }
        }
    }

    buildTypes {
        // APK de uso pessoal: assinado com a chave de testes, mas sem permitir depuração.
        getByName("debug") {
            isDebuggable = false
        }
        getByName("release") {
            isDebuggable = false
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("deck")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
}
