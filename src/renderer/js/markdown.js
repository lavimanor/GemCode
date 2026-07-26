export function stripToolBlocks(text) {
  let cleaned = text;
  const tags = ['write_file', 'read_file', 'search_replace', 'execute_command'];

  for (const tag of tags) {
    const completeRegex = new RegExp(`<${tag}[^>]*>[\\s\\S]*?<\\/${tag}>`, 'g');
    cleaned = cleaned.replace(completeRegex, '');

    const selfCloseRegex = new RegExp(`<${tag}[^>]*\\/?>`, 'g');
    cleaned = cleaned.replace(selfCloseRegex, '');

    const unclosedRegex = new RegExp(`<${tag}[\\s\\S]*$`, 'i');
    cleaned = cleaned.replace(unclosedRegex, '');
  }

  return cleaned;
}

export function parseMarkdown(text) {
  let processedText = stripToolBlocks(text);

  const fenceCount = (processedText.match(/```/g) || []).length;
  if (fenceCount % 2 !== 0) {
    processedText += '\n```';
  }

  const codeBlocks = [];
  processedText = processedText.replace(/```([\w-]*)\n([\s\S]*?)\n```/g, (match, lang, code) => {
    const placeholder = `__CODE_BLOCK_${codeBlocks.length}__`;
    codeBlocks.push({ lang: lang || 'code', code });
    return placeholder;
  });

  let html = processedText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  html = html.replace(/^### (.*$)/gim, '<h3 class="md-h3">$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2 class="md-h2">$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1 class="md-h1">$1</h1>');

  html = html.replace(/^\&gt;\s?(.*$)/gim, '<blockquote class="md-blockquote">$1</blockquote>');
  html = html.replace(/^---$/gim, '<hr class="md-hr">');

  html = html.replace(/^[\*\-]\s+(.*$)/gim, '<li class="md-li">$1</li>');
  html = html.replace(/(<li class="md-li">[\s\S]*?<\/li>)(?!\s*<li)/gi, '<ul class="md-ul">$1</ul>');

  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');

  codeBlocks.forEach((block, index) => {
    const placeholder = `__CODE_BLOCK_${index}__`;
    const escapedCode = block.code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const codeBlockHtml = `<div class="code-block-container">
      <div class="code-header">
        <span class="code-lang">${block.lang}</span>
        <button class="copy-code-btn" title="Copy code snippet">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          <span>Copy</span>
        </button>
      </div>
      <pre class="code-body"><code>${escapedCode}</code></pre>
    </div>`;

    html = html.split(placeholder).join(codeBlockHtml);
  });

  return html;
}

export function setupCopyButtonListener(containerElement) {
  if (!containerElement) return;
  containerElement.addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('.copy-code-btn');
    if (!copyBtn) return;

    const block = copyBtn.closest('.code-block-container');
    if (!block) return;

    const codeEl = block.querySelector('code');
    if (!codeEl) return;

    try {
      await navigator.clipboard.writeText(codeEl.textContent);
      const label = copyBtn.querySelector('span');
      const original = label ? label.textContent : 'Copy';
      if (label) label.textContent = 'Copied!';
      copyBtn.classList.add('copied');

      setTimeout(() => {
        if (label) label.textContent = original;
        copyBtn.classList.remove('copied');
      }, 2000);
    } catch (err) {
      console.error('Failed to copy code snippet', err);
    }
  });
}