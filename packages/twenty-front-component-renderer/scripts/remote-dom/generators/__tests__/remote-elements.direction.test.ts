/** @jest-environment node */
import { Project } from 'ts-morph';

import { HTML_COMMON_PROPERTIES } from '@/constants/HtmlCommonProperties';
import { COMMON_HTML_EVENTS } from '@/constants/CommonHtmlEvents';

import { generateRemoteElements } from '../remote-elements.generator';

describe('remote DOM direction generation', () => {
  it('generates direction in both the type and runtime schema from the authoritative common properties', () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const generated = generateRemoteElements(
      project,
      [{
        name: 'HtmlDiv',
        customElementName: 'html-div',
        htmlTag: 'div',
        properties: HTML_COMMON_PROPERTIES,
        events: COMMON_HTML_EVENTS,
      }],
      HTML_COMMON_PROPERTIES,
      COMMON_HTML_EVENTS,
    ).getFullText();

    expect(HTML_COMMON_PROPERTIES.dir).toEqual({ type: 'string', optional: true });
    expect(generated).toMatch(/['"]?dir['"]?\?: string/);
    expect(generated).toMatch(/['"]?dir['"]?:\s*\{\s*type:\s*String\s*\}/);
    expect(generated).toContain('properties: HTML_COMMON_PROPERTIES_CONFIG');
  });
});
