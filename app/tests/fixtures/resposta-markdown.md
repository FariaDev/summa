## Limite de uma função

O limite de $f(x) = x^2$ quando $x$ se aproxima de $2$ é **4**, porque os valores se aproximam sem depender do valor em $2$:

$$\lim_{x \to 2} x^2 = 4$$

Para conferir:

- substitua $x = 2$ na expressão;
- simplifique antes de concluir;
- teste um valor perto, como $2{,}01$.

Em código, `quadrado(2)` devolve `4`:

```js
const quadrado = (x) => x * x;
quadrado(2); // 4
```
