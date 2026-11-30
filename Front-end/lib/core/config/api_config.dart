class ApiConfig {
  ApiConfig._();

  // Endereço da API. Antes o padrão era um túnel ngrok gratuito, que muda de
  // endereço a cada sessão e derrubava o app publicado sem aviso. Agora o
  // padrão é a API local e o endereço de cada ambiente é passado no build:
  //   flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000   (emulador Android)
  //   flutter build web --dart-define=API_BASE_URL=https://sua-api.exemplo.com
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:3000',
  );
}
