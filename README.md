# creating-your--city
ブラウザで遊ぶアイソメトリックの街づくり経営シミュレーション(TypeScript + Vite + PixiJS)。

## 起動

```bash
npm install
npm run dev
```

## テスト

```bash
npm test
```

## 操作

- 画面下のツールバーでツールを選ぶ
- 道路: 始点から終点までドラッグ(任意の角度で引ける)
- 区画・伐採・撤去: ドラッグでなぞる
- 発電所: ドラッグで範囲を指定(最大10×10)。その他の施設はクリック
- 右ドラッグ: 移動、ホイール: ズーム、Space: 一時停止
- URLに `?seed=数値` を付けると同じ地形を再現できる

要件は [docs/requirements.md](docs/requirements.md) を参照。
