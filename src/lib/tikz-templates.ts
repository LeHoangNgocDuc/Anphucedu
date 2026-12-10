export interface TikzTemplateItem {
  id: string;
  grade: '6' | '7' | '8' | '9' | '10' | '11' | '12';
  label: string;
  code: string;
}

export const TIKZ_GRADE_TABS: Array<{ grade: TikzTemplateItem['grade']; label: string }> = [
  { grade: '6', label: 'Toán 6' },
  { grade: '7', label: 'Toán 7' },
  { grade: '8', label: 'Toán 8' },
  { grade: '9', label: 'Toán 9' },
  { grade: '10', label: 'Toán 10' },
  { grade: '11', label: 'Toán 11' },
  { grade: '12', label: 'Toán 12' },
];

export const TIKZ_TEMPLATES_6_TO_12: TikzTemplateItem[] = [
  // ===================== TOÁN 6 =====================
  {
    id: 'g6_number_line',
    grade: '6',
    label: 'Tia số nằm ngang (0, a, b, c)',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\draw[thick, ->] (0, 0) -- (7.4, 0);
  \\draw[thick] (0, -0.15) -- (0, 0.15);
  \\coordinate (A) at (1.8, 0);
  \\coordinate (B) at (4.0, 0);
  \\coordinate (C) at (6.0, 0);
  \\tkzDrawPoints(A,B,C)
  \\node[below] at (0, -0.15) {$0$};
  \\node[below] at (A) {$a$};
  \\node[below] at (B) {$b$};
  \\node[below] at (C) {$c$};
\\end{tikzpicture}`,
  },
  {
    id: 'g6_venn',
    grade: '6',
    label: 'Sơ đồ Venn giao 2 tập hợp A, B',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\draw[thick, blue, fill=blue!10, fill opacity=0.45] (-1.0, 0) ellipse (1.85 and 1.15);
  \\draw[thick, red, fill=red!10, fill opacity=0.45] (1.0, 0) ellipse (1.85 and 1.15);
  \\node[above left, blue] at (-2.35, 0.85) {$A$};
  \\node[above right, red] at (2.35, 0.85) {$B$};
  \\fill (-1.65, 0.25) circle (2pt); \\node[right] at (-1.65, 0.25) {$1$};
  \\fill (-1.5, -0.35) circle (2pt); \\node[right] at (-1.5, -0.35) {$2$};
  \\fill (-0.1, 0.28) circle (2pt); \\node[right] at (-0.1, 0.28) {$3$};
  \\fill (-0.1, -0.3) circle (2pt); \\node[right] at (-0.1, -0.3) {$4$};
  \\fill (1.4, 0.25) circle (2pt); \\node[right] at (1.4, 0.25) {$5$};
  \\fill (1.45, -0.35) circle (2pt); \\node[right] at (1.45, -0.35) {$6$};
\\end{tikzpicture}`,
  },
  {
    id: 'g6_midpoint',
    grade: '6',
    label: 'Đoạn thẳng AB & Trung điểm M',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (A) at (-3.0, 0);
  \\coordinate (B) at (3.0, 0);
  \\coordinate (M) at (0, 0);
  \\draw[thick] (-3.7, 0) -- (3.7, 0);
  \\tkzMarkSegments[mark=|](A,M M,B)
  \\tkzDrawPoints(A,M,B)
  \\node[below] at (A) {$A$};
  \\node[below, blue] at (M) {$M$};
  \\node[below] at (B) {$B$};
  \\node[above] at (-1.5, 0.15) {$4\\text{ cm}$};
  \\node[above] at (1.5, 0.15) {$4\\text{ cm}$};
\\end{tikzpicture}`,
  },
  {
    id: 'g6_trapezoid',
    grade: '6',
    label: 'Hình thang cân & Đường cao (Chu vi, Diện tích)',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (A) at (-1.4, 2.2);
  \\coordinate (B) at (1.4, 2.2);
  \\coordinate (C) at (2.6, 0);
  \\coordinate (D) at (-2.6, 0);
  \\coordinate (H) at (-1.4, 0);
  \\draw[thick] (A) -- (B) -- (C) -- (D) -- cycle;
  \\draw[thick, dashed, blue] (A) -- (H);
  \\tkzMarkRightAngle[size=0.24](A,H,C)
  \\tkzMarkSegments[mark=|](A,D B,C)
  \\tkzDrawPoints(A,B,C,D,H)
  \\node[above left] at (A) {$A$};
  \\node[above right] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[below left] at (D) {$D$};
  \\node[below, blue] at (H) {$H$};
  \\node[above] at (0, 2.2) {$a$};
  \\node[below] at (0.4, -0.08) {$b$};
  \\node[right, blue] at (-1.35, 1.1) {$h$};
\\end{tikzpicture}`,
  },

  // ===================== TOÁN 7 =====================
  {
    id: 'g7_parallel',
    grade: '7',
    label: 'Hai đường thẳng song song a // b',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\draw[thick] (-3.2, 1.15) -- (3.2, 1.15);
  \\draw[thick] (-3.2, -1.15) -- (3.2, -1.15);
  \\draw[thick, blue] (-1.2, -2.0) -- (1.2, 2.0);
  \\coordinate (A) at (0.69, 1.15);
  \\coordinate (B) at (-0.69, -1.15);
  \\coordinate (Ar) at (2.5, 1.15);
  \\coordinate (Br) at (2.5, -1.15);
  \\tkzMarkAngle[size=0.55, red](B,A,Ar)
  \\tkzMarkAngle[size=0.55, blue](Br,B,A)
  \\tkzDrawPoints(A,B)
  \\node[above left] at (A) {$A$};
  \\node[above left] at (B) {$B$};
  \\node[above] at (2.9, 1.15) {$a$};
  \\node[above] at (2.9, -1.15) {$b$};
  \\node[right, blue] at (1.2, 1.95) {$c$};
  \\node[below right, red] at (1.05, 0.92) {$116^\\circ$};
  \\node[right, blue] at (-0.05, -0.92) {$x$};
\\end{tikzpicture}`,
  },
  {
    id: 'g7_isosceles',
    grade: '7',
    label: 'Tam giác cân & Đường trung tuyến/cao',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (B) at (-2.35, 0);
  \\coordinate (C) at (2.35, 0);
  \\coordinate (H) at (0, 0);
  \\coordinate (A) at (0, 3.1);
  \\draw[thick] (A) -- (B) -- (C) -- cycle;
  \\draw[thick, dashed, blue] (A) -- (H);
  \\tkzMarkRightAngle[size=0.24](C,H,A)
  \\tkzMarkSegments[mark=|](A,B A,C)
  \\tkzMarkSegments[mark=||](B,H H,C)
  \\tkzDrawPoints(A,B,C,H)
  \\node[above] at (A) {$A$};
  \\node[below left] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[below] at (H) {$H$};
\\end{tikzpicture}`,
  },
  {
    id: 'g7_right_bisector',
    grade: '7',
    label: 'Tam giác vuông & Tia phân giác BD',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (A) at (0, 0);
  \\coordinate (B) at (0, 2.9);
  \\coordinate (C) at (4.3, 0);
  \\coordinate (D) at (1.52, 0);
  \\coordinate (E) at ($(B)!(D)!(C)$);
  \\draw[thick] (A) -- (B) -- (C) -- cycle;
  \\draw[thick, blue] (B) -- (D);
  \\draw[thick, dashed, red] (D) -- (E);
  \\tkzMarkRightAngle[size=0.24](B,A,C)
  \\tkzMarkRightAngle[size=0.24, red](D,E,C)
  \\tkzDrawPoints(A,B,C,D,E)
  \\node[below left] at (A) {$A$};
  \\node[above left] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[below, blue] at (D) {$D$};
  \\node[above right, red] at (E) {$E$};
\\end{tikzpicture}`,
  },
  {
    id: 'g7_box_3d',
    grade: '7',
    label: 'Hình hộp chữ nhật (3D nét đứt)',
    code: `\\begin{tikzpicture}[scale=0.95]
  \\coordinate (A) at (0, 0);
  \\coordinate (B) at (3.6, 0);
  \\coordinate (C) at (4.8, 1.0);
  \\coordinate (D) at (1.2, 1.0);
  \\coordinate (A1) at (0, 2.5);
  \\coordinate (B1) at (3.6, 2.5);
  \\coordinate (C1) at (4.8, 3.5);
  \\coordinate (D1) at (1.2, 3.5);
  \\draw[thick] (A) -- (B) -- (C) -- (C1) -- (B1) -- (A1) -- cycle;
  \\draw[thick] (B) -- (B1);
  \\draw[thick] (A1) -- (D1) -- (C1);
  \\draw[thick, dashed, gray] (A) -- (D) -- (C);
  \\draw[thick, dashed, gray] (D) -- (D1);
  \\tkzDrawPoints(A,B,C,D,A1,B1,C1,D1)
  \\node[below left] at (A) {$A$};
  \\node[below right] at (B) {$B$};
  \\node[right] at (C) {$C$};
  \\node[above left] at (D) {$D$};
  \\node[left] at (A1) {$A'$};
  \\node[below right] at (B1) {$B'$};
  \\node[above right] at (C1) {$C'$};
  \\node[above left] at (D1) {$D'$};
\\end{tikzpicture}`,
  },

  // ===================== TOÁN 8 =====================
  {
    id: 'g8_thales',
    grade: '8',
    label: 'Định lí Thalès (MN // BC)',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (A) at (0.6, 3.3);
  \\coordinate (B) at (-2.2, 0);
  \\coordinate (C) at (2.8, 0);
  \\coordinate (M) at ($(A)!0.48!(B)$);
  \\coordinate (N) at ($(A)!0.48!(C)$);
  \\draw[thick] (A) -- (B) -- (C) -- cycle;
  \\draw[thick, blue] (M) -- (N);
  \\tkzDrawPoints(A,B,C,M,N)
  \\node[above] at (A) {$A$};
  \\node[below left] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[left, blue] at (M) {$M$};
  \\node[right, blue] at (N) {$N$};
  \\node[below] at (0.3, -0.25) {$MN \\parallel BC$};
\\end{tikzpicture}`,
  },
  {
    id: 'g8_parallelogram',
    grade: '8',
    label: 'Hình bình hành ABCD & Hai đường chéo',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (D) at (-2.2, 0);
  \\coordinate (C) at (1.8, 0);
  \\coordinate (A) at (-1.0, 2.3);
  \\coordinate (B) at (3.0, 2.3);
  \\coordinate (O) at (0.4, 1.15);
  \\draw[thick] (A) -- (B) -- (C) -- (D) -- cycle;
  \\draw[thick, dashed, blue] (A) -- (C);
  \\draw[thick, dashed, blue] (B) -- (D);
  \\tkzMarkSegments[mark=|](A,O O,C)
  \\tkzMarkSegments[mark=||](B,O O,D)
  \\tkzDrawPoints(A,B,C,D,O)
  \\node[above left] at (A) {$A$};
  \\node[above right] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[below left] at (D) {$D$};
  \\node[above, blue] at (0.4, 1.25) {$O$};
\\end{tikzpicture}`,
  },
  {
    id: 'g8_linear_graph',
    grade: '8',
    label: 'Đồ thị hàm số bậc nhất y = ax + b',
    code: `\\begin{tikzpicture}[scale=0.9]
  \\draw[gray!20] (-2.5, -2.5) grid (3.5, 3.5);
  \\draw[thick, ->] (-2.8, 0) -- (3.8, 0);
  \\draw[thick, ->] (0, -2.8) -- (0, 3.8);
  \\draw[very thick, blue, domain=-1.8:2.3, samples=20] plot (\\x, {1.2*\\x + 0.8});
  \\coordinate (A) at (0, 0.8);
  \\coordinate (B) at (-0.67, 0);
  \\tkzDrawPoints(A,B)
  \\node[below right] at (3.7, 0) {$x$};
  \\node[left] at (0, 3.7) {$y$};
  \\node[below left] at (0, 0) {$O$};
  \\node[right, blue] at (2.1, 3.2) {$y = ax + b$};
\\end{tikzpicture}`,
  },
  {
    id: 'g8_pyramid_quad',
    grade: '8',
    label: 'Hình chóp tứ giác đều S.ABCD',
    code: `\\begin{tikzpicture}[scale=0.95]
  \\coordinate (A) at (-1.3, 1.0);
  \\coordinate (B) at (-2.4, -0.4);
  \\coordinate (C) at (1.5, -0.4);
  \\coordinate (D) at (2.6, 1.0);
  \\coordinate (O) at (0.1, 0.3);
  \\coordinate (S) at (0.1, 3.6);
  \\draw[thick] (S) -- (B) -- (C) -- (D) -- cycle;
  \\draw[thick] (S) -- (C);
  \\draw[thick, dashed] (S) -- (A) -- (B);
  \\draw[thick, dashed] (A) -- (D);
  \\draw[thick, dashed, gray] (A) -- (C) (B) -- (D);
  \\draw[thick, dashed, blue] (S) -- (O);
  \\tkzMarkRightAngle[size=0.22, blue](S,O,C)
  \\tkzDrawPoints(S,A,B,C,D,O)
  \\node[above] at (S) {$S$};
  \\node[left] at (A) {$A$};
  \\node[below left] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[right] at (D) {$D$};
  \\node[below, blue] at (O) {$O$};
\\end{tikzpicture}`,
  },

  // ===================== TOÁN 9 =====================
  {
    id: 'g9_circle_chord',
    grade: '9',
    label: 'Đường tròn (O; R), dây cung AB & OH ⊥ AB',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (O) at (0, 0);
  \\coordinate (A) at (-1.85, -1.12);
  \\coordinate (B) at (1.85, -1.12);
  \\coordinate (H) at (0, -1.12);
  \\draw[thick] (O) circle (2.16);
  \\draw[thick, blue] (A) -- (B);
  \\draw[thick] (O) -- (A);
  \\draw[thick] (O) -- (B);
  \\draw[thick, dashed, red] (O) -- (H);
  \\tkzMarkRightAngle[size=0.22, red](O,H,B)
  \\tkzMarkSegments[mark=|](A,H H,B)
  \\tkzDrawPoints(O,A,B,H)
  \\node[above] at (O) {$O$};
  \\node[below left] at (A) {$A$};
  \\node[below right] at (B) {$B$};
  \\node[below, red] at (H) {$H$};
  \\node[above left] at (-0.95, -0.45) {$R$};
\\end{tikzpicture}`,
  },
  {
    id: 'g9_two_tangents',
    grade: '9',
    label: 'Hai tiếp tuyến cắt nhau MA, MB tới (O)',
    code: `\\begin{tikzpicture}[scale=0.95]
  \\coordinate (O) at (0, 0);
  \\coordinate (M) at (4.0, 0);
  \\coordinate (A) at (0.9, 1.66);
  \\coordinate (B) at (0.9, -1.66);
  \\coordinate (H) at (0.9, 0);
  \\draw[thick] (O) circle (1.89);
  \\draw[thick, blue] (M) -- (A);
  \\draw[thick, blue] (M) -- (B);
  \\draw[thick] (O) -- (A);
  \\draw[thick] (O) -- (B);
  \\draw[thick, dashed, red] (O) -- (M);
  \\draw[thick, dashed, gray] (A) -- (B);
  \\tkzMarkRightAngle[size=0.22](O,A,M)
  \\tkzMarkRightAngle[size=0.22](O,B,M)
  \\tkzMarkSegments[mark=|](M,A M,B)
  \\tkzDrawPoints(O,M,A,B,H)
  \\node[left] at (O) {$O$};
  \\node[right, blue] at (M) {$M$};
  \\node[above] at (A) {$A$};
  \\node[below] at (B) {$B$};
  \\node[below left] at (H) {$H$};
\\end{tikzpicture}`,
  },
  {
    id: 'g9_inscribed_quad',
    grade: '9',
    label: 'Tứ giác nội tiếp & Góc nội tiếp chắn cung',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (O) at (0, 0);
  \\coordinate (A) at (-1.55, 1.48);
  \\coordinate (B) at (1.35, 1.66);
  \\coordinate (C) at (1.92, -0.95);
  \\coordinate (D) at (-1.75, -1.24);
  \\draw[thick] (O) circle (2.14);
  \\draw[thick, blue] (A) -- (B) -- (C) -- (D) -- cycle;
  \\draw[thick, dashed, gray] (A) -- (C) (B) -- (D);
  \\tkzDrawPoints(O,A,B,C,D)
  \\node[below] at (O) {$O$};
  \\node[above left] at (A) {$A$};
  \\node[above right] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[below left] at (D) {$D$};
\\end{tikzpicture}`,
  },
  {
    id: 'g9_trig_elevation',
    grade: '9',
    label: 'Tam giác vuông — Góc nâng / Lượng giác thực tế',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (A) at (0, 0);
  \\coordinate (B) at (4.4, 0);
  \\coordinate (C) at (4.4, 2.8);
  \\draw[thick] (A) -- (B) -- (C) -- cycle;
  \\tkzMarkRightAngle[size=0.25](A,B,C)
  \\tkzMarkAngle[size=0.65, red](B,A,C)
  \\tkzDrawPoints(A,B,C)
  \\node[below left] at (A) {$A$};
  \\node[below right] at (B) {$B$};
  \\node[above right] at (C) {$C$};
  \\node[right, red] at (0.8, 0.28) {$35^\\circ$};
  \\node[right, blue] at (4.5, 1.4) {$h$};
  \\node[below] at (2.2, -0.1) {$d$};
\\end{tikzpicture}`,
  },
  {
    id: 'g9_sector_cone',
    grade: '9',
    label: 'Hình quạt tròn & Hình nón (3D)',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (O) at (-2.4, 0);
  \\draw[thick, blue, fill=blue!15, fill opacity=0.55] (-2.4, 0) -- (20:1.7) arc (20:110:1.7) -- cycle;
  \\draw[thick] (O) circle (1.7);
  \\tkzDrawPoints(O)
  \\node[below] at (O) {$O$};
  \\node[above right, blue] at (-1.9, 0.7) {$n^\\circ$};
  \\coordinate (S) at (2.4, 2.2);
  \\coordinate (I) at (2.4, -0.9);
  \\coordinate (L) at (0.8, -0.9);
  \\coordinate (R) at (4.0, -0.9);
  \\draw[thick] (S) -- (L);
  \\draw[thick] (S) -- (R);
  \\draw[thick] (0.8, -0.9) arc (180:360:1.6 and 0.45);
  \\draw[thick, dashed] (4.0, -0.9) arc (0:180:1.6 and 0.45);
  \\draw[thick, dashed, red] (S) -- (I) -- (R);
  \\tkzMarkRightAngle[size=0.2, red](S,I,R)
  \\tkzDrawPoints(S,I)
  \\node[above] at (S) {$S$};
  \\node[below] at (I) {$I$};
  \\node[left, red] at (2.35, 0.7) {$h$};
  \\node[below, red] at (3.2, -0.95) {$r$};
\\end{tikzpicture}`,
  },

  // ===================== TOÁN 10 =====================
  {
    id: 'g10_parabola',
    grade: '10',
    label: 'Đồ thị Parabol y = ax² + bx + c',
    code: `\\begin{tikzpicture}[scale=0.85]
  \\draw[gray!20] (-2.5, -2.0) grid (3.5, 4.0);
  \\draw[thick, ->] (-2.8, 0) -- (3.8, 0);
  \\draw[thick, ->] (0, -2.3) -- (0, 4.2);
  \\draw[very thick, blue, domain=-1.3:3.3, samples=60] plot (\\x, {(\\x - 1)^2 - 1.5});
  \\draw[dashed, red] (1, -2.1) -- (1, 3.8);
  \\coordinate (I) at (1, -1.5);
  \\tkzDrawPoints(I)
  \\node[below right] at (3.7, 0) {$x$};
  \\node[left] at (0, 4.1) {$y$};
  \\node[below left] at (0, 0) {$O$};
  \\node[below right, red] at (I) {$I(1; -1,5)$};
\\end{tikzpicture}`,
  },
  {
    id: 'g10_vectors',
    grade: '10',
    label: 'Quy tắc hình bình hành cộng vectơ',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (A) at (0, 0);
  \\coordinate (B) at (3.4, 0.4);
  \\coordinate (D) at (1.3, 2.3);
  \\coordinate (C) at (4.7, 2.7);
  \\draw[very thick, blue, ->] (A) -- (B);
  \\draw[very thick, green, ->] (A) -- (D);
  \\draw[very thick, red, ->] (A) -- (C);
  \\draw[thick, dashed, gray] (B) -- (C) -- (D);
  \\tkzDrawPoints(A,B,C,D)
  \\node[below left] at (A) {$A$};
  \\node[below right] at (B) {$B$};
  \\node[above right] at (C) {$C$};
  \\node[above left] at (D) {$D$};
  \\node[below, blue] at (1.8, 0.15) {$\\vec{a}$};
  \\node[left, green] at (0.6, 1.3) {$\\vec{b}$};
  \\node[above, red] at (2.4, 1.5) {$\\vec{a} + \\vec{b}$};
\\end{tikzpicture}`,
  },
  {
    id: 'g10_halfplane',
    grade: '10',
    label: 'Miền nghiệm bất phương trình bậc nhất 2 ẩn',
    code: `\\begin{tikzpicture}[scale=0.85]
  \\draw[gray!20] (-2.0, -2.0) grid (4.0, 4.0);
  \\fill[blue!15, fill opacity=0.55] (-2.0, -2.0) -- (-2.0, 3.5) -- (3.5, -2.0) -- cycle;
  \\draw[thick, ->] (-2.3, 0) -- (4.3, 0);
  \\draw[thick, ->] (0, -2.3) -- (0, 4.3);
  \\draw[very thick, blue] (-2.0, 3.5) -- (3.5, -2.0);
  \\node[below right] at (4.2, 0) {$x$};
  \\node[left] at (0, 4.2) {$y$};
  \\node[below left] at (0, 0) {$O$};
  \\node[above right, blue] at (0.6, 1.2) {$x + y = 1,5$};
\\end{tikzpicture}`,
  },
  {
    id: 'g10_trig_circle',
    grade: '10',
    label: 'Đường tròn lượng giác (sin α, cos α)',
    code: `\\begin{tikzpicture}[scale=1.1]
  \\draw[thick, ->] (-2.4, 0) -- (2.6, 0);
  \\draw[thick, ->] (0, -2.4) -- (0, 2.6);
  \\coordinate (O) at (0, 0);
  \\coordinate (A) at (1.9, 0);
  \\coordinate (M) at (1.22, 1.46);
  \\coordinate (H) at (1.22, 0);
  \\coordinate (K) at (0, 1.46);
  \\draw[thick] (O) circle (1.9);
  \\draw[very thick, blue] (O) -- (M);
  \\draw[thick, dashed, red] (M) -- (H);
  \\draw[thick, dashed, green] (M) -- (K);
  \\tkzMarkAngle[size=0.45, blue](A,O,M)
  \\tkzDrawPoints(O,M,H,K)
  \\node[below right] at (2.5, 0) {$x$};
  \\node[left] at (0, 2.5) {$y$};
  \\node[below left] at (O) {$O$};
  \\node[above right, blue] at (M) {$M$};
  \\node[below, red] at (H) {$\\cos\\alpha$};
  \\node[left, green] at (K) {$\\sin\\alpha$};
\\end{tikzpicture}`,
  },

  // ===================== TOÁN 11 =====================
  {
    id: 'g11_sin_graph',
    grade: '11',
    label: 'Đồ thị hàm số lượng giác y = sin x',
    code: `\\begin{tikzpicture}[scale=0.85]
  \\draw[gray!20] (-3.5, -2.0) grid (4.5, 2.0);
  \\draw[thick, ->] (-3.8, 0) -- (4.8, 0);
  \\draw[thick, ->] (0, -2.2) -- (0, 2.3);
  \\draw[very thick, blue, domain=-3.14:4.2, samples=80] plot (\\x, {1.4*sin(\\x)});
  \\node[below right] at (4.7, 0) {$x$};
  \\node[left] at (0, 2.2) {$y$};
  \\node[below left] at (0, 0) {$O$};
  \\node[left] at (0, 1.4) {$1$};
  \\node[left] at (0, -1.4) {$-1$};
  \\node[above, blue] at (1.57, 1.5) {$y = \\sin x$};
\\end{tikzpicture}`,
  },
  {
    id: 'g11_pyramid_perp',
    grade: '11',
    label: 'Hình chóp S.ABCD có SA ⊥ (ABCD)',
    code: `\\begin{tikzpicture}[scale=0.95]
  \\coordinate (A) at (0, 0.8);
  \\coordinate (B) at (-1.4, -0.7);
  \\coordinate (C) at (2.3, -0.7);
  \\coordinate (D) at (3.4, 0.8);
  \\coordinate (S) at (0, 3.8);
  \\draw[thick] (S) -- (B) -- (C) -- (D) -- cycle;
  \\draw[thick] (S) -- (C);
  \\draw[thick, dashed, blue] (S) -- (A);
  \\draw[thick, dashed] (A) -- (B);
  \\draw[thick, dashed] (A) -- (D);
  \\tkzMarkRightAngle[size=0.25, blue](S,A,D)
  \\tkzMarkRightAngle[size=0.22, blue](S,A,B)
  \\tkzDrawPoints(S,A,B,C,D)
  \\node[above] at (S) {$S$};
  \\node[left, blue] at (A) {$A$};
  \\node[below left] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[right] at (D) {$D$};
\\end{tikzpicture}`,
  },
  {
    id: 'g11_prism_tri',
    grade: '11',
    label: 'Hình lăng trụ đứng tam giác ABC.A\'B\'C\'',
    code: `\\begin{tikzpicture}[scale=0.95]
  \\coordinate (A) at (0, 0);
  \\coordinate (B) at (1.6, -1.1);
  \\coordinate (C) at (3.6, 0);
  \\coordinate (A1) at (0, 2.8);
  \\coordinate (B1) at (1.6, 1.7);
  \\coordinate (C1) at (3.6, 2.8);
  \\draw[thick] (A) -- (B) -- (C) -- (C1) -- (B1) -- (A1) -- cycle;
  \\draw[thick] (B) -- (B1);
  \\draw[thick] (A1) -- (C1);
  \\draw[thick, dashed, gray] (A) -- (C);
  \\tkzMarkRightAngle[size=0.22](A1,A,B)
  \\tkzDrawPoints(A,B,C,A1,B1,C1)
  \\node[left] at (A) {$A$};
  \\node[below] at (B) {$B$};
  \\node[right] at (C) {$C$};
  \\node[above left] at (A1) {$A'$};
  \\node[below left] at (B1) {$B'$};
  \\node[above right] at (C1) {$C'$};
\\end{tikzpicture}`,
  },
  {
    id: 'g11_exp_log',
    grade: '11',
    label: 'Đồ thị hàm số mũ y = aˣ & lôgarit y = logₐx',
    code: `\\begin{tikzpicture}[scale=0.85]
  \\draw[gray!20] (-2.5, -2.5) grid (3.5, 3.5);
  \\draw[thick, ->] (-2.8, 0) -- (3.8, 0);
  \\draw[thick, ->] (0, -2.8) -- (0, 3.8);
  \\draw[dashed, gray] (-2.4, -2.4) -- (3.4, 3.4);
  \\draw[very thick, blue, domain=-2.4:1.75, samples=50] plot (\\x, {2^\\x});
  \\draw[very thick, red, domain=0.18:3.5, samples=50] plot (\\x, {ln(\\x)/ln(2)});
  \\node[below right] at (3.7, 0) {$x$};
  \\node[left] at (0, 3.7) {$y$};
  \\node[below left] at (0, 0) {$O$};
  \\node[right, blue] at (1.5, 3.1) {$y = 2^x$};
  \\node[below right, red] at (2.2, 1.2) {$y = \\log_2 x$};
\\end{tikzpicture}`,
  },

  // ===================== TOÁN 12 =====================
  {
    id: 'g12_cubic',
    grade: '12',
    label: 'Đồ thị hàm bậc ba y = ax³ + bx² + cx + d',
    code: `\\begin{tikzpicture}[scale=0.85]
  \\draw[gray!20] (-2.5, -2.5) grid (3.0, 3.5);
  \\draw[thick, ->] (-2.8, 0) -- (3.3, 0);
  \\draw[thick, ->] (0, -2.8) -- (0, 3.8);
  \\draw[very thick, blue, domain=-1.95:2.15, samples=70] plot (\\x, {0.5*\\x^3 - 1.5*\\x + 0.5});
  \\coordinate (C1) at (-1, 1.5);
  \\coordinate (C2) at (1, -0.5);
  \\draw[dashed, gray] (-1, 0) -- (C1) -- (0, 1.5);
  \\draw[dashed, gray] (1, 0) -- (C2) -- (0, -0.5);
  \\tkzDrawPoints(C1,C2)
  \\node[below right] at (3.2, 0) {$x$};
  \\node[left] at (0, 3.7) {$y$};
  \\node[below left] at (0, 0) {$O$};
  \\node[below] at (-1, 0) {$-1$};
  \\node[above] at (1, 0) {$1$};
\\end{tikzpicture}`,
  },
  {
    id: 'g12_rational',
    grade: '12',
    label: 'Đồ thị hàm phân thức (Tiệm cận đứng & ngang)',
    code: `\\begin{tikzpicture}[scale=0.82]
  \\draw[gray!20] (-2.5, -2.5) grid (4.5, 4.0);
  \\draw[thick, ->] (-2.8, 0) -- (4.8, 0);
  \\draw[thick, ->] (0, -2.8) -- (0, 4.2);
  \\draw[thick, dashed, red] (1, -2.6) -- (1, 4.0);
  \\draw[thick, dashed, red] (-2.6, 1) -- (4.6, 1);
  \\draw[very thick, blue, domain=-2.5:0.65, samples=50] plot (\\x, {(\\x + 0.2)/(\\x - 1)});
  \\draw[very thick, blue, domain=1.35:4.5, samples=50] plot (\\x, {(\\x + 0.2)/(\\x - 1)});
  \\node[below right] at (4.7, 0) {$x$};
  \\node[left] at (0, 4.1) {$y$};
  \\node[below left] at (0, 0) {$O$};
  \\node[right, red] at (1, 3.6) {$x = 1$};
  \\node[above, red] at (3.9, 1) {$y = 1$};
\\end{tikzpicture}`,
  },
  {
    id: 'g12_integral_area',
    grade: '12',
    label: 'Ứng dụng Tích phân — Diện tích hình phẳng',
    code: `\\begin{tikzpicture}[scale=0.88]
  \\draw[gray!20] (-1.0, -1.0) grid (4.0, 3.5);
  \\fill[teal!20, fill opacity=0.65, domain=0.5:2.8, samples=50] (0.5, 0) -- plot (\\x, {0.35*\\x^2 + 0.4}) -- (2.8, 0) -- cycle;
  \\draw[thick, ->] (-1.2, 0) -- (4.2, 0);
  \\draw[thick, ->] (0, -1.2) -- (0, 3.8);
  \\draw[very thick, blue, domain=-0.8:3.1, samples=60] plot (\\x, {0.35*\\x^2 + 0.4});
  \\draw[thick, dashed, red] (0.5, 0) -- (0.5, 0.49);
  \\draw[thick, dashed, red] (2.8, 0) -- (2.8, 3.14);
  \\node[below right] at (4.1, 0) {$x$};
  \\node[left] at (0, 3.7) {$y$};
  \\node[below left] at (0, 0) {$O$};
  \\node[below, red] at (0.5, 0) {$a$};
  \\node[below, red] at (2.8, 0) {$b$};
  \\node[above, teal] at (1.7, 0.55) {$S$};
  \\node[above left, blue] at (2.7, 3.1) {$y = f(x)$};
\\end{tikzpicture}`,
  },
  {
    id: 'g12_oxyz_sphere',
    grade: '12',
    label: 'Hệ tọa độ không gian Oxyz & Mặt cầu tâm I',
    code: `\\begin{tikzpicture}[scale=0.95]
  \\coordinate (O) at (0, 0);
  \\draw[thick, ->] (O) -- (-1.9, -1.35);
  \\draw[thick, ->] (O) -- (3.4, 0);
  \\draw[thick, ->] (O) -- (0, 3.1);
  \\coordinate (I) at (1.6, 1.35);
  \\draw[thick, blue] (I) circle (1.25);
  \\draw[thick, blue] (0.35, 1.35) arc (180:360:1.25 and 0.36);
  \\draw[thick, dashed, blue] (2.85, 1.35) arc (0:180:1.25 and 0.36);
  \\draw[thick, red] (I) -- (2.85, 1.35);
  \\tkzDrawPoints(O,I)
  \\node[below left] at (-1.9, -1.35) {$x$};
  \\node[right] at (3.4, 0) {$y$};
  \\node[above] at (0, 3.1) {$z$};
  \\node[above left] at (O) {$O$};
  \\node[above left, blue] at (I) {$I$};
  \\node[above, red] at (2.2, 1.4) {$R$};
\\end{tikzpicture}`,
  },
];
