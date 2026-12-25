plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val releaseStoreFile = System.getenv("PDK_ANDROID_KEYSTORE_PATH")
val releaseStorePassword = System.getenv("PDK_ANDROID_KEYSTORE_PASSWORD")
val releaseKeyAlias = System.getenv("PDK_ANDROID_KEY_ALIAS")
val releaseKeyPassword = System.getenv("PDK_ANDROID_KEY_PASSWORD")

android {
    namespace = "com.pattayadinosaurkingdom.ticketcontrol"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.pattayadinosaurkingdom.ticketcontrol"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        create("release") {
            if (!releaseStoreFile.isNullOrBlank()) {
                storeFile = file(releaseStoreFile)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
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
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.10.1")
}
