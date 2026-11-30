# C Programming: Data Types and Operators (DPP & Discussion Notes)

- **Subject:** CS & IT Engineering — C Programming
- **Topic:** Data Types and Operators
- **Instructor:** Abhishek Sharma Sir (PW)

---

## Q1. [MCQ]

Consider the following C program:

```c
#include <stdio.h>

int main(void) {
    int a;
    a = 2 * 6 / 5 + 3.0 / 2 + 1;
    printf("%d", a);
    return 0;
}
```

**The value of `a` is:**

- (A) `4.9`
- (B) `4.0`
- (C) `4.5`
- (D) `4`

### Answer
**(D) `4`**

### Explanation
1. Multiplication (`*`) and division (`/`) have higher precedence than addition (`+`) and associate from **left to right**.
2. Evaluate `2 * 6 / 5`:
   - `2 * 6` $= 12$
   - `12 / 5` $= 2$ *(integer division truncates the fractional part)*
3. Evaluate `3.0 / 2`:
   - Since `3.0` is a `double`, `2` is promoted to `double`, yielding $1.5$.
4. Perform the additions from left to right:
   $$a = 2 + 1.5 + 1 = 3.5 + 1 = 4.5$$
5. Because `a` is declared as an `int`, the `double` value $4.5$ is implicitly truncated to `4` upon assignment.

---

## Q2. [MCQ]

Consider the following C program:

```c
#include <stdio.h>

int main(void) {
    int a;
    a = 16.0 / 4 * 5 % 3;
    printf("%d", a);
    return 0;
}
```

**The value of `a` printed is:**

- (A) Compiler error
- (B) `8.0`
- (C) `2`
- (D) `8`

### Answer
**(A) Compiler error**

### Explanation
1. Division (`/`), multiplication (`*`), and modulus (`%`) all share the **same precedence** and associate from **left to right**.
2. Step-by-step evaluation:
   - `16.0 / 4` $= 4.0$ (`double`)
   - `4.0 * 5` $= 20.0$ (`double`)
   - `20.0 % 3` $\rightarrow$ **Compiler Error**
3. In C, the modulus operator (`%`) is **not allowed on floating-point operands** (`float` or `double`); both operands must be of integer type.

---

## Q3. [NAT]

Consider the following C program:

```c
#include <stdio.h>

void main() {
    int a;
    a = 32 > 24 > 13 > 10 > 8 > -1 > 0;
    printf("%d", a);
}
```

**The output is:** `______`

### Answer
**`1`**

### Explanation
The relational operator (`>`) associates from **left to right** and returns `1` for true and `0` for false.

Parenthesizing left to right:
```c
((((((32 > 24) > 13) > 10) > 8) > -1) > 0)
```

Step-by-step evaluation:
1. `32 > 24` $\rightarrow$ `1`
2. `1 > 13` $\rightarrow$ `0`
3. `0 > 10` $\rightarrow$ `0`
4. `0 > 8` $\rightarrow$ `0`
5. `0 > -1` $\rightarrow$ `1`
6. `1 > 0` $\rightarrow$ `1`

Thus, `a = 1`, and the program prints **`1`**.

---

## Q4. [NAT]

Consider the following C program:

```c
#include <stdio.h>

void main() {
    int a;
    a = 25 > 15 > 0 != 12 < 45 > 42 != 65;
    printf("%d", a);
}
```

**The output is:** `______`

### Answer
**`1`**

### Explanation
1. **Precedence:** Relational operators (`>`, `<`) have **higher precedence** than the inequality operator (`!=`). Both groups associate from **left to right**.
2. Grouping according to precedence and associativity:
   ```c
   (((25 > 15) > 0) != ((12 < 45) > 42)) != 65
   ```
3. Evaluate the relational sub-expressions first:
   - `(25 > 15) > 0` $\rightarrow$ `1 > 0` $\rightarrow$ `1`
   - `(12 < 45) > 42` $\rightarrow$ `1 > 42` $\rightarrow$ `0`
4. Substitute back into the `!=` expression and evaluate left to right:
   - `1 != 0 != 65`
   - `(1 != 0)` $\rightarrow$ `1`
   - `1 != 65` $\rightarrow$ `1`

Thus, `a = 1`, and the program prints **`1`**.

---

## Q5. [MCQ]

Consider the following C program:

```c
#include <stdio.h>

void main() {
    int a = 0, b = 1;
    a = (a = 5) && (b = 0);
    printf("%d", a);
    printf("%d", b);
}
```

**The output is:**

- (A) `50`
- (B) `00`
- (C) `10`
- (D) Compiler error

### Answer
**(B) `00`**

### Explanation
1. The logical AND operator (`&&`) always evaluates its **left operand first** (and introduces a sequence point).
2. `(a = 5)` assigns `5` to `a` and evaluates to `5` (non-zero, i.e., **true**).
3. Since the left operand is true, `&&` does not short-circuit and proceeds to evaluate the right operand `(b = 0)`.
4. `(b = 0)` assigns `0` to `b` and evaluates to `0` (**false**).
5. `5 && 0` evaluates to `0`, which is then assigned to `a` (overwriting `5`).
6. Now `a = 0` and `b = 0`. Both `printf` statements print `0`, producing **`00`**.

---

## Q6. [MCQ]

Consider the following statements:

- **P:** The precedence of the modulus operator is higher than multiplication or division operator.
- **Q:** The result of the modulus operator contains the sign of the second operand.

**Which of the following statements is/are INCORRECT?**

- (A) Only P
- (B) Only Q
- (C) Both P and Q
- (D) Neither P nor Q

### Answer
**(C) Both P and Q**

### Explanation
- **Statement P is INCORRECT:** The modulus operator (`%`) has the **same precedence** as multiplication (`*`) and division (`/`), with left-to-right associativity.
- **Statement Q is INCORRECT:** In C (C99 and later), the result of the modulus operator (`a % b`) takes the sign of the **first operand** (the dividend `a`). For example, `-5 % 2` evaluates to `-1`, whereas `5 % -2` evaluates to `1`.

---

## Q7. [MCQ]

Consider the following C program:

```c
#include <stdio.h>

void main() {
    int a = 2022;
    printf("%d%d%d", a != 2024, a = 2023, a == 2021);
}
```

**The output is:**

- (A) `020220`
- (B) `020231`
- (C) `002021`
- (D) `120230`

### Answer
**(D) `120230`**

### Explanation
Whether the arguments are evaluated right-to-left (common on x86/GCC) or left-to-right, the printed output is the same:

- **Left-to-Right Evaluation:**
  1. `a != 2024` $\rightarrow$ `2022 != 2024` $\rightarrow$ `1`
  2. `a = 2023` $\rightarrow$ assigns `2023` to `a` and returns `2023`
  3. `a == 2021` $\rightarrow$ `2023 == 2021` $\rightarrow$ `0`
- **Right-to-Left Evaluation:**
  1. `a == 2021` $\rightarrow$ `2022 == 2021` $\rightarrow$ `0`
  2. `a = 2023` $\rightarrow$ assigns `2023` to `a` and returns `2023`
  3. `a != 2024` $\rightarrow$ `2023 != 2024` $\rightarrow$ `1`

In both cases, `printf` prints the arguments from left to right as **`120230`**.

> **Note:** Strictly according to the C standard, modifying `a` and reading `a` in the same function call argument list without an intervening sequence point is **undefined behavior**, as the order of evaluation of function arguments is unspecified. However, for standard exam purposes, the intended answer is **(D) `120230`**.

---

## Q8. [NAT]

Consider the following C program:

```c
#include <stdio.h>

void main() {
    int x = -2023;
    printf("%d", ~(x = x + 5));
}
```

**The output is:** `______`

### Answer
**`2017`**

### Explanation
1. First, evaluate the inner assignment expression:
   $$x = x + 5 = -2023 + 5 = -2018$$
2. Next, apply the bitwise NOT (1's complement) operator `~` to $-2018$.
3. In 2's complement representation, the bitwise NOT of any integer $n$ is given by:
   $$\sim n = -(n + 1)$$
4. Substituting $n = -2018$:
   $$\sim(-2018) = -(-2018 + 1) = -(-2017) = 2017$$

Thus, the program prints **`2017`**.

---

## Quick Answer Key

| Question | Type | Answer |
| :---: | :---: | :---: |
| **Q1** | MCQ | **(D) `4`** |
| **Q2** | MCQ | **(A) Compiler error** |
| **Q3** | NAT | **`1`** |
| **Q4** | NAT | **`1`** |
| **Q5** | MCQ | **(B) `00`** |
| **Q6** | MCQ | **(C) Both P and Q** |
| **Q7** | MCQ | **(D) `120230`** |
| **Q8** | NAT | **`2017`** |