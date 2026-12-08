export const MD_SAMPLE_NOTES = `# Python Functions & Functional Programming (Lectures 01–04)

## 1. Functions & Arguments
- **Positional Arguments**: Values are matched strictly by parameter order.
- **Keyword Arguments**: Values are matched by parameter name; order does not matter.
- **\`*args\` & \`**kwargs\`**: Collect extra positional arguments as a \`tuple\` and keyword arguments as a \`dict\`.

## 2. Variable Scope & Closures (LEGB Rule)
- Lookup order: **Local → Enclosing → Global → Built-in**.
- Use \`global\` to rebind a module-level variable; use \`nonlocal\` to rebind an enclosing function variable.

## 3. Time & Space Complexity Note
$$T(n) = T(n-1) + O(1) \\implies O(n)$$

\`\`\`python
# Quick lambda + filter + map example
nums = [1, 2, 3, 4, 5]
evens_sq = list(map(lambda x: x * x, filter(lambda x: x % 2 == 0, nums)))
\`\`\`
`;

export const MD_SAMPLE_DPP = `# DPP: Arrays & Recursion
Subject: Data Structures & Algorithms

## Q1. [MCQ] [1 Mark]
What is the worst-case time complexity of accessing the $k$-th element in a Python \`list\`?
(A) $O(1)$
(B) $O(\\log n)$
(C) $O(n)$
(D) $O(n \\log n)$
**Answer:** A
**Explanation:** Python \`list\` is backed by a contiguous dynamic array of object pointers, so random index access takes $O(1)$ time.

## Q2. [NAT] [2 Marks]
How many recursive calls are made by \`fib(4)\` if \`fib(0)=0, fib(1)=1\` without memoization?
**Answer:** 9
**Explanation:** Call tree has $F(4)\\to F(3)+F(2)$ with total nodes $= 9$.
`;

export const MD_SAMPLE_PYQ = `# GATE 2024 CS PYQ Paper
Paper: CS

## Q1. [GATE 2024] [Algorithms - Dynamic Programming]
Consider a $0/1$ Knapsack problem with $n$ items and integer capacity $W$. The standard DP solution runs in:
(A) $O(n + W)$
(B) $O(nW)$
(C) $O(2^n)$
(D) $O(n \\log W)$
**Answer:** B
**Explanation:** The DP table has $(n+1) \\times (W+1)$ states, each computed in $O(1)$ time, giving pseudo-polynomial time $O(nW)$.

## Q2. [GATE 2023] [Python / Programming - Scope]
What is the output when a nested function modifies an enclosing variable using \`nonlocal\`?
(A) UnboundLocalError
(B) Modifies the enclosing scope variable
(C) Modifies global variable
(D) SyntaxError
**Answer:** B
**Explanation:** \`nonlocal\` binds the identifier to the nearest enclosing non-global scope.
`;
