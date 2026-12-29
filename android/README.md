# App Android

Mostra a app web (`PM_ANDROID_URL`) e acrescenta o que o browser não deixa: tocar como uma
chamada, com o ecrã de Atender/Recusar também com o telemóvel bloqueado.

## O que é preciso (uma vez)

1. **Firebase** (gratuito, <https://console.firebase.google.com>): criar um projeto e, nele, uma
   app Android com o pacote `pt.personalmanagement.app`.
2. **Chave de assinatura**: tem de ser sempre a mesma, senão o telemóvel recusa atualizar.
   Guardar uma cópia fora do GitHub.

   ```sh
   keytool -genkeypair -v -keystore pm.jks -alias pm -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 pm.jks
   ```

3. **GitHub** › Settings › Secrets and variables › Actions:

   | Nome | Tipo | Valor |
   |---|---|---|
   | `PM_ANDROID_KEYSTORE_BASE64` | secret | o `pm.jks` em base64 |
   | `PM_ANDROID_KEYSTORE_PASSWORD` | secret | a password da chave |
   | `PM_FIREBASE_PROJETO` | variable | `project_id` do `google-services.json` |
   | `PM_FIREBASE_APP` | variable | `mobilesdk_app_id` |
   | `PM_FIREBASE_CHAVE` | variable | `current_key` |
   | `PM_FIREBASE_REMETENTE` | variable | `project_number` |

4. **Render** › Environment:
   - `PM_FIREBASE_CONTA`: o JSON de Definições do projeto › Contas de serviço › Gerar nova
     chave privada (**segredo**: só no Render).
   - `PM_APK_URL`: `https://github.com/derson26/personal_management/releases/download/android/personal-management.apk`

O workflow `android.yml` compila em cada alteração a `android/` e, no `main` com os segredos
definidos, publica o APK nesse endereço.

## Compilar

`ANDROID_HOME=<sdk> gradle -p android assembleDebug lintDebug` (Java 17+, Gradle 8.14, SDK 35).
