plugins {
    id("com.android.application")
}

android {
    namespace = "com.tubekids.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.gabitube.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 3
        versionName = "1.2"
    }

    buildFeatures {
        buildConfig = true
    }

    // Chave da versão "Casa" (APK instalado direto). Não é a chave da Play Store.
    signingConfigs {
        create("casa") {
            storeFile = file("casa.keystore")
            storePassword = "gabitube"
            keyAlias = "casa"
            keyPassword = "gabitube"
        }
    }

    flavorDimensions += "dist"
    productFlavors {
        // Para instalar em casa: player blindado, só com os botões do GabiTube.
        create("casa") {
            dimension = "dist"
            applicationIdSuffix = ".casa"
            resValue("string", "app_name", "GabiTube")
            buildConfigField("boolean", "PLAY_STORE", "false")
            signingConfig = signingConfigs.getByName("casa")
        }
        // Para a Google Play: controles normais do YouTube (regras do YouTube).
        // O .aab sai sem assinatura e é assinado com a chave de upload da Nífer.
        create("play") {
            dimension = "dist"
            resValue("string", "app_name", "GabiTube")
            buildConfigField("boolean", "PLAY_STORE", "true")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.11.0")
}
