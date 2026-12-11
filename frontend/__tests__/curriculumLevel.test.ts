import { toCurriculumLevel, topicLevel } from '../src/types/catalog';

describe('curriculum levels', () => {
  it('keeps SS1 to SS3 and maps anything else to SS1', () => {
    expect(toCurriculumLevel('SS2')).toBe('SS2');
    expect(toCurriculumLevel('SS3')).toBe('SS3');
    expect(toCurriculumLevel('JSS3')).toBe('SS1');
    expect(toCurriculumLevel(null)).toBe('SS1');
  });

  it('treats topics cached before levels existed as SS1', () => {
    expect(topicLevel({})).toBe('SS1');
    expect(topicLevel({ level: 'SS3' })).toBe('SS3');
  });
});
