import * as vscode from "vscode";

const VIEW_TYPE = "excalidraw.editor";

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      new ExcalidrawEditorProvider(context),
      { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: false }
    )
  );
}

export function deactivate() {}

class ExcalidrawEditorProvider implements vscode.CustomTextEditorProvider {
  constructor(private readonly context: vscode.ExtensionContext) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel
  ): Promise<void> {
    const webview = webviewPanel.webview;
    webview.options = { enableScripts: true, localResourceRoots: [this.context.extensionUri] };
    webview.html = this.getHtml(webview);

    // Track edits originating from the webview so we don't echo them back.
    let lastPushedText = "";

    const pushDocument = () => {
      const text = document.getText();
      lastPushedText = text;
      webview.postMessage({ type: "load", text });
    };

    const pushTheme = () => {
      webview.postMessage({ type: "theme", theme: currentTheme() });
    };

    const changeSub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== document.uri.toString()) return;
      if (e.document.getText() === lastPushedText) return;
      pushDocument();
    });

    const themeSub = vscode.window.onDidChangeActiveColorTheme(() => pushTheme());

    webviewPanel.onDidDispose(() => {
      changeSub.dispose();
      themeSub.dispose();
    });

    webview.onDidReceiveMessage(async (msg: { type: string; text?: string }) => {
      if (msg.type === "ready") {
        pushTheme();
        pushDocument();
        return;
      }
      if (msg.type === "save" && typeof msg.text === "string") {
        if (msg.text === document.getText()) return;
        lastPushedText = msg.text;
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
          document.uri,
          new vscode.Range(0, 0, document.lineCount, 0),
          msg.text
        );
        await vscode.workspace.applyEdit(edit);
      }
    });
  }

  private getHtml(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, "dist", "webview.js")
    );
    const assetsUriRaw = webview
      .asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, "dist", "assets"))
      .toString();
    const assetPath = assetsUriRaw.endsWith("/") ? assetsUriRaw : assetsUriRaw + "/";
    const nonce = getNonce();
    const csp = [
      `default-src 'none'`,
      `img-src ${webview.cspSource} https: data: blob:`,
      `font-src ${webview.cspSource} data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}' ${webview.cspSource} 'unsafe-eval'`,
      `connect-src ${webview.cspSource} data: blob:`,
      `worker-src ${webview.cspSource} blob:`,
    ].join("; ");
    return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Excalidraw</title>
    <style>
      html, body, #root { height: 100%; margin: 0; padding: 0; overflow: hidden; }
      body { background: var(--vscode-editor-background, #fff); }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script nonce="${nonce}">window.EXCALIDRAW_ASSET_PATH = "${assetPath}";</script>
    <script nonce="${nonce}" src="${scriptUri}"></script>
  </body>
</html>`;
  }
}

function currentTheme(): "light" | "dark" {
  const kind = vscode.window.activeColorTheme.kind;
  return kind === vscode.ColorThemeKind.Dark || kind === vscode.ColorThemeKind.HighContrast
    ? "dark"
    : "light";
}

function getNonce(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let s = "";
  for (let i = 0; i < 32; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}
