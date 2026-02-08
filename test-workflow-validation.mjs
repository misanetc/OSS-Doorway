import https from 'https';

function fetchWorkflowFile() {
  return new Promise((resolve, reject) => {
    const url = 'https://raw.githubusercontent.com/misanetc/github-actions-python-ci/main/.github/workflows/main.yml';
    
    https.get(url, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        if (res.statusCode === 200) {
          resolve(data);
        } else {
          reject(new Error(`HTTP ${res.statusCode}: ${data}`));
        }
      });
    }).on('error', (err) => {
      reject(err);
    });
  });
}

async function testWorkflowValidation() {
  try {
    console.log('Fetching workflow file from GitHub...\n');
    const workflowContent = await fetchWorkflowFile();
    
    console.log('=== WORKFLOW FILE CONTENT ===');
    console.log(workflowContent);
    console.log('\n=== END OF CONTENT ===\n');
    
    // Test the validation logic
    const expectedOS = 'ubuntu-latest';
    const escapedOS = expectedOS.replace(/-/g, '\\-');
    
    console.log('Testing validation patterns...\n');
    
    const patterns = [
      { name: 'Pattern 1: runs-on: ubuntu-latest (same line, no quotes)', 
        regex: new RegExp(`runs-on\\s*:\\s*${escapedOS}`, 'i') },
      { name: 'Pattern 2: runs-on: "ubuntu-latest" (same line, with quotes)', 
        regex: new RegExp(`runs-on\\s*:\\s*["']${escapedOS}["']`, 'i') },
      { name: 'Pattern 3: runs-on:\\n    ubuntu-latest (value on next line)', 
        regex: new RegExp(`runs-on\\s*:.*?\\n\\s*${escapedOS}`, 'i') },
      { name: 'Pattern 4: runs-on:\\n    "ubuntu-latest" (value on next line, quoted)', 
        regex: new RegExp(`runs-on\\s*:.*?\\n\\s*["']${escapedOS}["']`, 'i') },
    ];
    
    let anyMatch = false;
    for (const pattern of patterns) {
      const matches = pattern.regex.test(workflowContent);
      console.log(`${pattern.name}: ${matches ? '✅ MATCH' : '❌ NO MATCH'}`);
      if (matches) {
        anyMatch = true;
        // Show the match
        const match = workflowContent.match(pattern.regex);
        if (match) {
          console.log(`  Match found: "${match[0]}"`);
        }
      }
    }
    
    // Test fallback
    const hasRunsOn = workflowContent.toLowerCase().includes('runs-on');
    const hasUbuntuLatest = workflowContent.toLowerCase().includes(expectedOS.toLowerCase());
    console.log(`\nFallback check:`);
    console.log(`  Contains 'runs-on': ${hasRunsOn ? '✅' : '❌'}`);
    console.log(`  Contains 'ubuntu-latest': ${hasUbuntuLatest ? '✅' : '❌'}`);
    console.log(`  Fallback would pass: ${hasRunsOn && hasUbuntuLatest ? '✅' : '❌'}`);
    
    console.log(`\n=== FINAL RESULT ===`);
    const finalResult = anyMatch || (hasRunsOn && hasUbuntuLatest);
    console.log(`Validation would ${finalResult ? '✅ PASS' : '❌ FAIL'}`);
    
    // Show the exact lines containing runs-on
    console.log('\n=== LINES CONTAINING "runs-on" ===');
    const lines = workflowContent.split('\n');
    lines.forEach((line, index) => {
      if (line.toLowerCase().includes('runs-on')) {
        console.log(`Line ${index + 1}: ${line}`);
        // Show next few lines too
        for (let i = 1; i <= 3 && index + i < lines.length; i++) {
          console.log(`Line ${index + i + 1}: ${lines[index + i]}`);
        }
      }
    });
    
    // Test the exact logic from the handler
    console.log('\n=== TESTING HANDLER LOGIC ===');
    const paramLower = 'must run on ubuntu-latest';
    const osMatch = paramLower.match(/ubuntu-latest|windows-latest|macos-latest/);
    if (osMatch) {
      const expectedOS2 = osMatch[0];
      const escapedOS2 = expectedOS2.replace(/-/g, '\\-');
      const patterns2 = [
        new RegExp(`runs-on\\s*:\\s*${escapedOS2}`, 'i'),
        new RegExp(`runs-on\\s*:\\s*["']${escapedOS2}["']`, 'i'),
        new RegExp(`runs-on\\s*:.*?\\n\\s*${escapedOS2}`, 'i'),
        new RegExp(`runs-on\\s*:.*?\\n\\s*["']${escapedOS2}["']`, 'i')
      ];
      const passed = patterns2.some(pattern => pattern.test(workflowContent)) ||
                     (workflowContent.toLowerCase().includes('runs-on') && 
                      workflowContent.toLowerCase().includes(expectedOS2.toLowerCase()));
      console.log(`Handler logic result: ${passed ? '✅ PASS' : '❌ FAIL'}`);
    }
    
  } catch (error) {
    console.error('Error:', error.message);
    console.error(error.stack);
  }
}

testWorkflowValidation();
