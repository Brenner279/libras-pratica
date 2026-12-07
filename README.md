# Libras em Prática — PWA, Datilologia e Tradutor Experimental

Aplicação educativa instalável para praticar o alfabeto manual da Libras e experimentar o reconhecimento de sinais completos previamente cadastrados pelo usuário. O processamento de imagem acontece no próprio dispositivo.

## Modos do aplicativo

### 1. Prática do alfabeto manual

O navegador utiliza o **MediaPipe Hand Landmarker** para localizar os 21 pontos de referência da mão. O modo mantém o fluxo de montagem de palavras, referências visuais, gravação de poses pessoais e comparação de trajetórias para as letras com movimento.

### 2. Tradutor experimental de sinais cadastrados

O segundo módulo permite montar um vocabulário pessoal com palavras ou glosas. Ele combina dois modelos locais do MediaPipe Tasks Vision:

- **Hand Landmarker (numHands: 2)**: acompanha até duas mãos e seus 21 pontos cada.
- **Pose Landmarker**: acompanha pontos-chave da postura, incluindo nariz, ombros, cotovelos, punhos e quadris.

A cada quadro, as mãos e os pontos corporais são normalizados em relação ao centro dos ombros e à distância entre eles. Assim, a comparação fica menos dependente da distância da pessoa até a câmera.

O fluxo é:

1. Ative a câmera e clique em **Ativar modo tradutor**.
2. Digite a palavra ou glosa que identifica o sinal, por exemplo OI.
3. Clique em **Gravar amostra** e execute o sinal durante a captura.
4. Repita o cadastro de três a cinco vezes para o mesmo sinal.
5. Para testar, pressione e segure **Segurar para sinalizar**, execute o sinal e solte.
6. O sistema compara a sequência com as amostras do dicionário usando **Dynamic Time Warping (DTW)**.
7. Quando uma correspondência fica dentro do limiar configurado, a glosa é adicionada à barra de frase.

O buffer de reconhecimento mantém até 45 quadros por captura. A gravação é acionada pelo usuário para reduzir falsos positivos em movimentos neutros. O limiar pode ser ajustado na interface: valores menores são mais rigorosos.

### Dicionário e portabilidade

Os sinais, as amostras e as sequências de landmarks ficam no **IndexedDB** do navegador. O vídeo não é gravado nem enviado pelo aplicativo. Os botões **Exportar JSON** e **Importar JSON** permitem fazer cópias de segurança e compartilhar vocabulários entre dispositivos. Cada sinal aceita até cinco amostras.

A barra de frase acumula as glosas reconhecidas. **Falar em português** usa a Web Speech API (speechSynthesis, idioma pt-BR) quando o navegador e o dispositivo oferecem uma voz compatível.

## Primeiro carregamento e uso offline

A primeira abertura deve acontecer com internet. O service worker prepara o armazenamento local e baixa:

- interface, estilos, manifesto, ícone e módulo do tradutor;
- imagens de referência A–Z;
- MediaPipe Tasks Vision 1.2.0;
- arquivos WebAssembly (SIMD e fallback sem SIMD);
- modelo Hand Landmarker;
- modelo Pose Landmarker Lite.

A preparação pode levar mais tempo por causa do modelo corporal. O service worker só assume a página depois que os recursos obrigatórios forem armazenados. Ao terminar a instalação inicial, feche e abra o aplicativo novamente. Depois disso, os modelos e os reconhecedores são executados localmente, sem internet.

**Atenção:** não limpe os dados do site/aplicativo nem os dados de navegação do Chrome, pois isso pode apagar os arquivos offline. Atualizações publicadas no GitHub Pages precisam ser carregadas enquanto o Chromebook estiver conectado à internet.

## Câmera e privacidade

A câmera exige autorização e uma origem segura (HTTPS ou localhost). O vídeo é processado no próprio dispositivo e não é enviado pelo aplicativo. O aplicativo armazena apenas vetores numéricos derivados dos landmarks: não salva vídeos nem fotografias das sessões. As poses do alfabeto permanecem no armazenamento local; o dicionário de sinais usa IndexedDB.

## Limites pedagógicos e técnicos

- Esta versão reconhece **somente sinais que tenham sido gravados no dicionário local**. Não é um tradutor universal de Libras.
- A saída atual são glosas/palavras isoladas. A ordem das glosas não é convertida para a gramática do português.
- Expressões faciais, movimentos de sobrancelhas, bochechas e boca ainda não entram no vetor de reconhecimento.
- O DTW compara sequências de landmarks e não compreende o significado linguístico dos sinais.
- A qualidade depende da câmera, enquadramento, iluminação, visibilidade dos ombros e mãos, consistência das amostras e variantes regionais.
- Cadastre três a cinco repetições por sinal. O limiar padrão é inicial e precisa ser ajustado com testes reais; uma porcentagem de correspondência não representa confiança linguística certificada.
- Não utilize o protótipo para avaliação de proficiência, atendimento de saúde, decisões oficiais ou substituição de intérpretes.
- As configurações, orientações, movimentos e variantes regionais devem ser conferidos com materiais didáticos confiáveis e pessoas surdas/profissionais fluentes em Libras.

## Tecnologias

- HTML, CSS e JavaScript (ES Modules)
- Progressive Web App: Web App Manifest e Service Worker
- MediaPipe Tasks Vision 1.2.0 — Hand Landmarker e Pose Landmarker Lite
- WebAssembly e modelos armazenados no cache local
- Câmera via navigator.mediaDevices.getUserMedia
- IndexedDB para o dicionário e as amostras temporais
- DTW (Dynamic Time Warping) para comparação de sequências
- JSON para exportação e importação de vocabulários
- Web Speech API para síntese de voz em pt-BR
- Capacitor 7 para APK Android de teste

## Desenvolvimento local

Sirva a raiz do repositório por HTTPS ou localhost:

~~~bash
python -m http.server 8000
~~~

Acesse http://localhost:8000. A primeira preparação offline precisa de internet para baixar a biblioteca, os arquivos WASM e os dois modelos.

## Aplicativo Android (APK de teste)

O repositório também compila uma versão Android usando Capacitor. O workflow do GitHub Actions copia os arquivos web, baixa os modelos Hand Landmarker e Pose Landmarker, inclui os assets do MediaPipe e compila o APK de depuração.

Para gerar:

1. Abra a aba **Actions** do repositório.
2. Selecione **Gerar APK Android — Libras em Prática**.
3. Clique em **Run workflow**.
4. Quando a execução terminar com sucesso, baixe o artefato **Libras-em-Pratica-APK-debug**.
5. Extraia o ZIP e instale app-debug.apk em um Android de teste.

A cada atualização de index.html, app.js, translator.js, estilos, manifesto, ícones ou referências, o workflow também é acionado automaticamente na branch principal. Esta é uma compilação de depuração, não uma versão assinada para publicação na Play Store.

## Créditos

Projeto educacional independente para apoio à aprendizagem de datilologia e experimentação com reconhecimento local de sinais em Libras.
