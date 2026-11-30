import { CbtQuestion } from '../pages/CbtSetupPage';

// ─── PW DPP: Data Types and Operators (8 Questions from PW DPP) ──────────────
export const PW_DPP_QUESTIONS: CbtQuestion[] = [
  {
    id: 'pw-q1',
    number: 1,
    type: 'MCQ',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

int main(void) {
    int a;
    a = 2 * 6 / 5 + 3.0 / 2 + 1;
    printf("%d", a);
    return 0;
}
\`\`\`

The value of \`a\` is:`,
    options: [
      { key: 'A', text: '4.9' },
      { key: 'B', text: '4.0' },
      { key: 'C', text: '4.5' },
      { key: 'D', text: '4' },
    ],
    correctAnswer: 'D',
    explanation:
      '2 * 6 / 5 = 12 / 5 = 2 (integer truncation). 3.0 / 2 = 1.5 (double). a = 2 + 1.5 + 1 = 4.5. Because a is int, 4.5 is truncated to 4.',
  },
  {
    id: 'pw-q2',
    number: 2,
    type: 'MCQ',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

int main(void) {
    int a;
    a = 16.0 / 4 * 5 % 3;
    printf("%d", a);
    return 0;
}
\`\`\`

The value of \`a\` printed is:`,
    options: [
      { key: 'A', text: 'Compiler error' },
      { key: 'B', text: '8.0' },
      { key: 'C', text: '2' },
      { key: 'D', text: '8' },
    ],
    correctAnswer: 'A',
    explanation:
      '16.0 / 4 * 5 evaluates to 20.0 (double). In C, the modulus operator (%) is not allowed on floating-point operands; both operands must be integer type.',
  },
  {
    id: 'pw-q3',
    number: 3,
    type: 'NAT',
    marks: 1,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int a;
    a = 32 > 24 > 13 > 10 > 8 > -1 > 0;
    printf("%d", a);
}
\`\`\`

The output is: ______`,
    options: [],
    correctAnswer: '1',
    explanation:
      'The > operator associates from left to right: 32 > 24 is 1. 1 > 13 is 0. 0 > 10 is 0. 0 > 8 is 0. 0 > -1 is 1 (0 is greater than -1). 1 > 0 is 1. Thus a = 1.',
  },
  {
    id: 'pw-q4',
    number: 4,
    type: 'NAT',
    marks: 1,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int a;
    a = 25 > 15 > 0 != 12 < 45 > 42 != 65;
    printf("%d", a);
}
\`\`\`

The output is: ______`,
    options: [],
    correctAnswer: '1',
    explanation:
      'Relational operators (>, <) have higher precedence than != and associate left to right. Left: (25 > 15) > 0 = 1 > 0 = 1. Right: (12 < 45) > 42 = 1 > 42 = 0. Expression: 1 != 0 != 65 -> (1 != 0) is 1 -> 1 != 65 is 1.',
  },
  {
    id: 'pw-q5',
    number: 5,
    type: 'MCQ',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int a = 0, b = 1;
    a = (a = 5) && (b = 0);
    printf("%d", a);
    printf("%d", b);
}
\`\`\`

The output is:`,
    options: [
      { key: 'A', text: '50' },
      { key: 'B', text: '00' },
      { key: 'C', text: '10' },
      { key: 'D', text: 'Compiler error' },
    ],
    correctAnswer: 'B',
    explanation:
      '(a = 5) assigns 5 to a and evaluates to 5 (true). && proceeds to evaluate (b = 0), which assigns 0 to b and evaluates to 0 (false). 5 && 0 is 0, which is assigned to a. Output: 00.',
  },
  {
    id: 'pw-q6',
    number: 6,
    type: 'MCQ',
    marks: 1,
    subject: 'C Programming',
    prompt: `Consider the following statements:

- P: The precedence of the modulus operator is higher than multiplication or division operator.
- Q: The result of the modulus operator contains the sign of the second operand.

Which of the following statements is/are INCORRECT?`,
    options: [
      { key: 'A', text: 'Only P' },
      { key: 'B', text: 'Only Q' },
      { key: 'C', text: 'Both P and Q' },
      { key: 'D', text: 'Neither P nor Q' },
    ],
    correctAnswer: 'C',
    explanation:
      'Both statements are INCORRECT. Statement P is incorrect because % has the same precedence as * and /. Statement Q is incorrect because in C (C99+), the result of % has the sign of the first operand (dividend).',
  },
  {
    id: 'pw-q7',
    number: 7,
    type: 'MCQ',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int a = 2022;
    printf("%d%d%d", a != 2024, a = 2023, a == 2021);
}
\`\`\`

The output is:`,
    options: [
      { key: 'A', text: '020220' },
      { key: 'B', text: '020231' },
      { key: 'C', text: '002021' },
      { key: 'D', text: '120230' },
    ],
    correctAnswer: 'D',
    explanation:
      'Under standard exam argument evaluation: a != 2024 is 1; a = 2023 assigns and returns 2023; a == 2021 is 0. Formatted output: 120230.',
  },
  {
    id: 'pw-q8',
    number: 8,
    type: 'NAT',
    marks: 2,
    subject: 'C Programming',
    prompt: `Consider the following C program:

\`\`\`c
#include <stdio.h>

void main() {
    int x = -2023;
    printf("%d", ~(x = x + 5));
}
\`\`\`

The output is: ______`,
    options: [],
    correctAnswer: '2017',
    explanation:
      'x = x + 5 = -2023 + 5 = -2018. In 2s complement, bitwise NOT is ~n = -(n + 1). ~(-2018) = -(-2018 + 1) = -(-2017) = 2017.',
  },
];
