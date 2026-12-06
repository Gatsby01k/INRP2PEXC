import java.util.Properties

plugins {
    id("com.android.application")
}

// ADR 0035: the app is the site. Everything it shows comes from APP_HOST; this project only gives it an icon, a launch
// screen, notifications under its own name, and the address bar taken away (Trusted Web Activity).
val appHost = "app.inrp2p.com"
// The public site, where the rate widget reads the market rate (the home page's own, cached at the edge).
val publicHost = "inrp2p.com"

// The upload key never enters the repository: `keystore.properties` beside this project (git-ignored), or the same four
// values in the environment (CI). Without them a release bundle is built unsigned.
val keystore = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}
fun signing(name: String): String? =
    (keystore.getProperty(name) ?: System.getenv("INRP2P_UPLOAD_${name.uppercase()}"))?.takeIf { it.isNotBlank() }

android {
    namespace = "com.inrp2p.app"
    compileSdk = 36

    defaultConfig {
        // Google Play knows the app by this id forever (`ANDROID_PACKAGE` in apps/web/src/server/app-install.ts).
        applicationId = "com.inrp2p.app"
        minSdk = 24
        targetSdk = 36
        versionCode = 4
        versionName = "1.3.0"

        resValue("string", "hostName", appHost)
        resValue("string", "publicHost", publicHost)
        // The site reads it from the icon's start to offer a newer app (`ANDROID_APP_VERSION` in the web's app-install.ts).
        resValue("string", "appVersion", versionCode.toString())
        resValue("string", "launchUrl", "https://$appHost/")
        resValue("string", "webManifestUrl", "https://$appHost/manifest.webmanifest")
        resValue("string", "providerAuthority", "com.inrp2p.app.fileprovider")
        // The app's half of the link: this app trusts that host (the host's half is its assetlinks.json).
        resValue(
            "string",
            "assetStatements",
            """[{"relation": ["delegate_permission/common.handle_all_urls"], "target": {"namespace": "web", "site": "https://$appHost"}}]""",
        )
    }

    signingConfigs {
        val store = signing("store_file")
        if (store != null) {
            create("upload") {
                storeFile = rootProject.file(store)
                storePassword = signing("store_password")
                keyAlias = signing("key_alias")
                keyPassword = signing("key_password")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfigs.findByName("upload")?.let { signingConfig = it }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        resValues = true
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
    // ADR 0036: SMS User Consent — the bank's SMS, one message at a time, with no permission to read messages.
    implementation("com.google.android.gms:play-services-auth-api-phone:18.3.1")
}
