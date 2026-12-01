import { Editor } from './editor';

try {
  (window as unknown as { editor: Editor }).editor = new Editor();
} catch (e) {
  document.body.innerHTML = `<pre style="padding:20px;color:#d23f3f;white-space:pre-wrap">No se pudo iniciar el editor:\n${String((e as Error)?.stack ?? e)}</pre>`;
  throw e;
}
