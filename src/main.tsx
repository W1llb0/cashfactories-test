import '@fontsource-variable/golos-text/wght.css';
import '@fontsource/sofia-sans-extra-condensed/700.css';
import '@fontsource/sofia-sans-extra-condensed/800.css';
import { createRoot } from 'react-dom/client';
import { session } from './session';
import { SaveFile } from './storage';
import './styles.css';
import { App } from './ui/App';

const root = createRoot(document.getElementById('root')!);

function Stop({ title, text, action }: { title: string; text: string; action?: { label: string; run: () => void } }) {
  return (
    <div className="stop">
      <h1>{title}</h1>
      <p>{text}</p>
      {action && <button className="btn primary" onClick={action.run}>{action.label}</button>}
    </div>
  );
}

async function boot() {
  let file: SaveFile | null = null;
  try {
    file = await SaveFile.open();
  } catch {
    // приватный режим или запрет на хранение: играть можно, сохранить нельзя
  }
  try {
    session.start(file, file && (await file.load()));
    root.render(<App />);
  } catch (e) {
    root.render(
      <Stop
        title="Сохранение не читается"
        text={`${e instanceof Error ? e.message : String(e)}. Старые данные пока на месте. Новая игра их сотрёт.`}
        action={{ label: 'Начать новую игру', run: () => void file!.clear().then(() => location.reload()) }}
      />,
    );
  }
}

// две вкладки с одной игрой затирали бы сохранение друг друга
if (navigator.locks) {
  void navigator.locks.request('larek', { ifAvailable: true }, (lock) => {
    if (!lock) {
      root.render(
        <Stop title="Игра уже открыта" text="Она идёт в другой вкладке. Закройте её и обновите эту страницу." action={{ label: 'Обновить', run: () => location.reload() }} />,
      );
      return;
    }
    void boot();
    return new Promise(() => {}); // держим замок, пока вкладка жива
  });
} else {
  void boot();
}
